import { NextResponse } from 'next/server'
import { MongoClient } from 'mongodb'
import { v4 as uuidv4 } from 'uuid'

const MONGO_URL = process.env.MONGO_URL
const DB_NAME = process.env.DB_NAME

let cachedClient = null
async function getDb() {
  if (!cachedClient) {
    cachedClient = new MongoClient(MONGO_URL)
    await cachedClient.connect()
  }
  return cachedClient.db(DB_NAME)
}

// ---------- Unit conversion ----------
// Base units: 'g' for mass, 'ml' for volume, 'piece' for count.
const UNIT_MAP = {
  kg:    { base: 'g',     factor: 1000 },
  g:     { base: 'g',     factor: 1 },
  l:     { base: 'ml',    factor: 1000 },
  litre: { base: 'ml',    factor: 1000 },
  ml:    { base: 'ml',    factor: 1 },
  piece: { base: 'piece', factor: 1 },
  pcs:   { base: 'piece', factor: 1 },
}

function toBase(qty, unit) {
  const u = UNIT_MAP[(unit || '').toLowerCase()]
  if (!u) return null
  return { base: u.base, qty: Number(qty) * u.factor }
}

function computeIngredientDerived(ing) {
  // returns { base_unit, cost_per_base } and pretty helpers
  const conv = toBase(ing.purchase_qty, ing.purchase_unit)
  if (!conv || !ing.purchase_price || conv.qty <= 0) {
    return { base_unit: null, cost_per_base: 0, cost_per_gram: null, cost_per_ml: null, cost_per_piece: null }
  }
  const cpb = Number(ing.purchase_price) / conv.qty
  return {
    base_unit: conv.base,
    cost_per_base: cpb,
    cost_per_gram:  conv.base === 'g'     ? cpb : null,
    cost_per_ml:    conv.base === 'ml'    ? cpb : null,
    cost_per_piece: conv.base === 'piece' ? cpb : null,
  }
}

function computeRecipe(recipe, ingredientMap) {
  const lines = (recipe.ingredients || []).map((li) => {
    const ing = ingredientMap[li.ingredient_id]
    if (!ing) return { ...li, ingredient_name: 'Unknown', line_cost: 0, error: 'Ingredient missing' }
    const derived = computeIngredientDerived(ing)
    const conv = toBase(li.qty, li.unit)
    if (!conv || !derived.base_unit) {
      return { ...li, ingredient_name: ing.name, line_cost: 0, error: 'Invalid unit' }
    }
    if (conv.base !== derived.base_unit) {
      return { ...li, ingredient_name: ing.name, line_cost: 0, error: `Unit mismatch: recipe uses ${conv.base}, ingredient is ${derived.base_unit}` }
    }
    const line_cost = conv.qty * derived.cost_per_base
    return {
      ingredient_id: li.ingredient_id,
      ingredient_name: ing.name,
      qty: Number(li.qty),
      unit: li.unit,
      base_qty: conv.qty,
      base_unit: conv.base,
      cost_per_base: derived.cost_per_base,
      line_cost,
    }
  })

  const ingredients_cost = lines.reduce((s, l) => s + (l.line_cost || 0), 0)
  const packaging_cost = Number(recipe.packaging_cost || 0)
  const labour_cost = Number(recipe.labour_cost || 0)
  const wastage_pct = Number(recipe.wastage_pct || 0)
  const subtotal = ingredients_cost + packaging_cost + labour_cost
  const wastage_amt = subtotal * (wastage_pct / 100)
  const total_cost = subtotal + wastage_amt
  const yield_qty = Math.max(Number(recipe.yield_qty || 1), 1)
  const cost_per_serving = total_cost / yield_qty

  const selling_price = recipe.selling_price != null && recipe.selling_price !== '' ? Number(recipe.selling_price) : null
  const target_food_cost_pct = recipe.target_food_cost_pct != null && recipe.target_food_cost_pct !== '' ? Number(recipe.target_food_cost_pct) : null

  let food_cost_pct = null
  let gross_profit = null
  let gross_margin_pct = null
  let suggested_selling_price = null

  if (selling_price && selling_price > 0) {
    food_cost_pct = (cost_per_serving / selling_price) * 100
    gross_profit = selling_price - cost_per_serving
    gross_margin_pct = (gross_profit / selling_price) * 100
  }
  if (target_food_cost_pct && target_food_cost_pct > 0) {
    suggested_selling_price = cost_per_serving / (target_food_cost_pct / 100)
  }

  return {
    lines,
    ingredients_cost,
    packaging_cost,
    labour_cost,
    wastage_pct,
    wastage_amt,
    subtotal,
    total_cost,
    yield_qty,
    cost_per_serving,
    selling_price,
    target_food_cost_pct,
    food_cost_pct,
    gross_profit,
    gross_margin_pct,
    suggested_selling_price,
  }
}

// ---------- Router ----------
async function handler(request, { params }) {
  const path = (params?.path || []).join('/')
  const method = request.method
  const db = await getDb()

  try {
    // Health
    if (path === '' || path === 'health') {
      return NextResponse.json({ ok: true, service: 'regulars-recipe-costing' })
    }

    // ---------- Ingredients ----------
    if (path === 'ingredients') {
      if (method === 'GET') {
        const items = await db.collection('ingredients').find({}).sort({ updated_at: -1 }).toArray()
        const enriched = items.map((i) => ({ ...i, _id: undefined, ...computeIngredientDerived(i) }))
        return NextResponse.json(enriched)
      }
      if (method === 'POST') {
        const body = await request.json()
        const now = new Date().toISOString()
        const doc = {
          id: uuidv4(),
          name: body.name,
          category: body.category || '',
          supplier: body.supplier || '',
          purchase_qty: Number(body.purchase_qty),
          purchase_unit: (body.purchase_unit || '').toLowerCase(),
          purchase_price: Number(body.purchase_price),
          created_at: now,
          updated_at: now,
        }
        await db.collection('ingredients').insertOne(doc)
        return NextResponse.json({ ...doc, _id: undefined, ...computeIngredientDerived(doc) })
      }
    }

    if (path.startsWith('ingredients/')) {
      const id = path.split('/')[1]
      if (method === 'PUT') {
        const body = await request.json()
        const update = {
          name: body.name,
          category: body.category || '',
          supplier: body.supplier || '',
          purchase_qty: Number(body.purchase_qty),
          purchase_unit: (body.purchase_unit || '').toLowerCase(),
          purchase_price: Number(body.purchase_price),
          updated_at: new Date().toISOString(),
        }
        await db.collection('ingredients').updateOne({ id }, { $set: update })
        const doc = await db.collection('ingredients').findOne({ id })
        return NextResponse.json({ ...doc, _id: undefined, ...computeIngredientDerived(doc) })
      }
      if (method === 'DELETE') {
        await db.collection('ingredients').deleteOne({ id })
        return NextResponse.json({ ok: true })
      }
    }

    // ---------- Recipes ----------
    if (path === 'recipes') {
      if (method === 'GET') {
        const recipes = await db.collection('recipes').find({}).sort({ updated_at: -1 }).toArray()
        const ingredients = await db.collection('ingredients').find({}).toArray()
        const map = Object.fromEntries(ingredients.map((i) => [i.id, i]))
        const enriched = recipes.map((r) => ({ ...r, _id: undefined, computed: computeRecipe(r, map) }))
        return NextResponse.json(enriched)
      }
      if (method === 'POST') {
        const body = await request.json()
        const now = new Date().toISOString()
        const doc = {
          id: uuidv4(),
          name: body.name,
          category: body.category || '',
          yield_qty: Number(body.yield_qty || 1),
          yield_label: body.yield_label || 'serving',
          notes: body.notes || '',
          ingredients: Array.isArray(body.ingredients) ? body.ingredients.map((li) => ({
            ingredient_id: li.ingredient_id,
            qty: Number(li.qty),
            unit: (li.unit || '').toLowerCase(),
          })) : [],
          packaging_cost: Number(body.packaging_cost || 0),
          labour_cost: Number(body.labour_cost || 0),
          wastage_pct: Number(body.wastage_pct || 0),
          selling_price: body.selling_price != null && body.selling_price !== '' ? Number(body.selling_price) : null,
          target_food_cost_pct: body.target_food_cost_pct != null && body.target_food_cost_pct !== '' ? Number(body.target_food_cost_pct) : null,
          created_at: now,
          updated_at: now,
        }
        await db.collection('recipes').insertOne(doc)
        const ingredients = await db.collection('ingredients').find({}).toArray()
        const map = Object.fromEntries(ingredients.map((i) => [i.id, i]))
        return NextResponse.json({ ...doc, _id: undefined, computed: computeRecipe(doc, map) })
      }
    }

    if (path.startsWith('recipes/')) {
      const id = path.split('/')[1]
      if (method === 'PUT') {
        const body = await request.json()
        const update = {
          name: body.name,
          category: body.category || '',
          yield_qty: Number(body.yield_qty || 1),
          yield_label: body.yield_label || 'serving',
          notes: body.notes || '',
          ingredients: Array.isArray(body.ingredients) ? body.ingredients.map((li) => ({
            ingredient_id: li.ingredient_id,
            qty: Number(li.qty),
            unit: (li.unit || '').toLowerCase(),
          })) : [],
          packaging_cost: Number(body.packaging_cost || 0),
          labour_cost: Number(body.labour_cost || 0),
          wastage_pct: Number(body.wastage_pct || 0),
          selling_price: body.selling_price != null && body.selling_price !== '' ? Number(body.selling_price) : null,
          target_food_cost_pct: body.target_food_cost_pct != null && body.target_food_cost_pct !== '' ? Number(body.target_food_cost_pct) : null,
          updated_at: new Date().toISOString(),
        }
        await db.collection('recipes').updateOne({ id }, { $set: update })
        const doc = await db.collection('recipes').findOne({ id })
        const ingredients = await db.collection('ingredients').find({}).toArray()
        const map = Object.fromEntries(ingredients.map((i) => [i.id, i]))
        return NextResponse.json({ ...doc, _id: undefined, computed: computeRecipe(doc, map) })
      }
      if (method === 'DELETE') {
        await db.collection('recipes').deleteOne({ id })
        return NextResponse.json({ ok: true })
      }
    }

    return NextResponse.json({ error: 'Not found', path, method }, { status: 404 })
  } catch (err) {
    console.error('API error:', err)
    return NextResponse.json({ error: String(err?.message || err) }, { status: 500 })
  }
}

export const GET = handler
export const POST = handler
export const PUT = handler
export const DELETE = handler
export const PATCH = handler
