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

// Base units: 'g' for mass, 'ml' for volume, 'piece' for count.
const FACTORS = { kg: 1000, g: 1, l: 1000, litre: 1000, ml: 1, piece: 1, pcs: 1 }
const BASES = { kg: 'g', g: 'g', l: 'ml', litre: 'ml', ml: 'ml', piece: 'piece', pcs: 'piece' }
const toBase = (qty, unit) => {
  const u = (unit || '').toLowerCase()
  const f = FACTORS[u]; const b = BASES[u]
  if (!f) return null
  return { base: b, qty: Number(qty) * f }
}

function computeIngredientDerived(ing) {
  const conv = toBase(ing.purchase_qty, ing.purchase_unit)
  if (!conv || !ing.purchase_price || conv.qty <= 0) return { base_unit: null, cost_per_base: 0, cost_per_gram: null, cost_per_ml: null, cost_per_piece: null }
  const cpb = Number(ing.purchase_price) / conv.qty
  return {
    base_unit: conv.base, cost_per_base: cpb,
    cost_per_gram: conv.base === 'g' ? cpb : null,
    cost_per_ml: conv.base === 'ml' ? cpb : null,
    cost_per_piece: conv.base === 'piece' ? cpb : null,
  }
}

function computePackagingDerived(p) {
  // Packaging is always piece
  const qty = Number(p.purchase_qty || 0)
  const price = Number(p.purchase_price || 0)
  const cost_per_piece = qty > 0 ? price / qty : 0
  return { cost_per_piece }
}

// Recursive recipe cost engine. Returns { total_cost, cost_per_yield_unit, ... }
function computeRecipe(recipe, ingredientMap, packagingMap, recipeMap, seen = new Set()) {
  if (recipe.id && seen.has(recipe.id)) {
    return { total_cost: 0, cost_per_yield_unit: 0, ingredients_cost: 0, packaging_cost: 0, subrecipe_cost: 0,
      labour_cost: 0, wastage_amt: 0, subtotal: 0, yield_qty: 1, cost_per_serving: 0,
      lines: [], packaging_lines: [], subrecipe_lines: [], selling_price: null, target_food_cost_pct: null,
      food_cost_pct: null, gross_profit: null, gross_margin_pct: null, suggested_selling_price: null,
      error: 'Circular sub-recipe reference' }
  }
  const nextSeen = new Set(seen); if (recipe.id) nextSeen.add(recipe.id)

  const lines = (recipe.ingredients || []).map((li) => {
    const ing = ingredientMap[li.ingredient_id]
    if (!ing) return { ...li, ingredient_name: 'Unknown', line_cost: 0, error: 'Ingredient missing' }
    const derived = computeIngredientDerived(ing)
    const conv = toBase(li.qty, li.unit)
    if (!conv || !derived.base_unit) return { ...li, ingredient_name: ing.name, line_cost: 0, error: 'Invalid unit' }
    if (conv.base !== derived.base_unit) return { ...li, ingredient_name: ing.name, line_cost: 0, error: `Unit mismatch (${conv.base} vs ${derived.base_unit})` }
    return { ingredient_id: li.ingredient_id, ingredient_name: ing.name, qty: Number(li.qty), unit: li.unit,
      base_qty: conv.qty, base_unit: conv.base, cost_per_base: derived.cost_per_base, line_cost: conv.qty * derived.cost_per_base }
  })

  const packaging_lines = (recipe.packaging_items || []).map((li) => {
    const p = packagingMap[li.packaging_id]
    if (!p) return { ...li, name: 'Unknown', line_cost: 0, error: 'Packaging missing' }
    const cpp = computePackagingDerived(p).cost_per_piece
    return { packaging_id: li.packaging_id, name: p.name, qty: Number(li.qty), cost_per_piece: cpp, line_cost: Number(li.qty) * cpp }
  })

  const subrecipe_lines = (recipe.sub_recipes || []).map((li) => {
    const sub = recipeMap[li.recipe_id]
    if (!sub) return { ...li, name: 'Unknown', line_cost: 0, error: 'Recipe missing' }
    const subC = computeRecipe(sub, ingredientMap, packagingMap, recipeMap, nextSeen)
    if (subC.error) return { ...li, name: sub.name, line_cost: 0, error: subC.error }
    const yUnit = (sub.yield_unit || 'piece').toLowerCase()
    const conv = toBase(li.qty, li.unit)
    if (!conv) return { ...li, name: sub.name, line_cost: 0, error: 'Invalid unit' }
    if (conv.base !== yUnit) return { ...li, name: sub.name, line_cost: 0, error: `Unit mismatch (${conv.base} vs ${yUnit})` }
    const subYieldQty = Math.max(Number(sub.yield_qty || 1), 1)
    // subC.total_cost is total; cost per one base unit of yield = total_cost / (yield_qty in base units)
    // But yield_qty is already expressed in yield_unit (which is the base unit), so:
    const cost_per_yield_base = subC.total_cost / subYieldQty
    return { recipe_id: li.recipe_id, name: sub.name, qty: Number(li.qty), unit: li.unit, base_qty: conv.qty,
      cost_per_yield_base, line_cost: conv.qty * cost_per_yield_base }
  })

  const ingredients_cost = lines.reduce((s, l) => s + (l.line_cost || 0), 0)
  const packaging_cost = packaging_lines.reduce((s, l) => s + (l.line_cost || 0), 0) + Number(recipe.packaging_cost || 0)
  const subrecipe_cost = subrecipe_lines.reduce((s, l) => s + (l.line_cost || 0), 0)
  const labour_cost = Number(recipe.labour_cost || 0)
  const wastage_pct = Number(recipe.wastage_pct || 0)
  const subtotal = ingredients_cost + packaging_cost + subrecipe_cost + labour_cost
  const wastage_amt = subtotal * (wastage_pct / 100)
  const total_cost = subtotal + wastage_amt
  const yield_qty = Math.max(Number(recipe.yield_qty || 1), 1)
  const cost_per_yield_unit = total_cost / yield_qty
  const cost_per_serving = cost_per_yield_unit // alias

  const selling_price = recipe.selling_price != null && recipe.selling_price !== '' ? Number(recipe.selling_price) : null
  const target = recipe.target_food_cost_pct != null && recipe.target_food_cost_pct !== '' ? Number(recipe.target_food_cost_pct) : null
  let food_cost_pct = null, gross_profit = null, gross_margin_pct = null, suggested_selling_price = null
  if (selling_price && selling_price > 0) {
    food_cost_pct = (cost_per_serving / selling_price) * 100
    gross_profit = selling_price - cost_per_serving
    gross_margin_pct = (gross_profit / selling_price) * 100
  }
  if (target && target > 0) suggested_selling_price = cost_per_serving / (target / 100)

  return { lines, packaging_lines, subrecipe_lines, ingredients_cost, packaging_cost, subrecipe_cost,
    labour_cost, wastage_pct, wastage_amt, subtotal, total_cost, yield_qty, yield_unit: recipe.yield_unit || 'piece',
    cost_per_yield_unit, cost_per_serving, selling_price, target_food_cost_pct: target,
    food_cost_pct, gross_profit, gross_margin_pct, suggested_selling_price }
}

async function loadMaps(db) {
  const [ingredients, packaging, recipes] = await Promise.all([
    db.collection('ingredients').find({}).toArray(),
    db.collection('packaging').find({}).toArray(),
    db.collection('recipes').find({}).toArray(),
  ])
  const ingredientMap = Object.fromEntries(ingredients.map((i) => [i.id, i]))
  const packagingMap = Object.fromEntries(packaging.map((i) => [i.id, i]))
  const recipeMap = Object.fromEntries(recipes.map((i) => [i.id, i]))
  return { ingredients, packaging, recipes, ingredientMap, packagingMap, recipeMap }
}

function cleanIngredientLines(arr) {
  return Array.isArray(arr) ? arr.filter((li) => li && li.ingredient_id).map((li) => ({
    ingredient_id: li.ingredient_id, qty: Number(li.qty || 0), unit: (li.unit || '').toLowerCase(),
  })) : []
}
function cleanPackagingLines(arr) {
  return Array.isArray(arr) ? arr.filter((li) => li && li.packaging_id).map((li) => ({
    packaging_id: li.packaging_id, qty: Number(li.qty || 0),
  })) : []
}
function cleanSubrecipeLines(arr) {
  return Array.isArray(arr) ? arr.filter((li) => li && li.recipe_id).map((li) => ({
    recipe_id: li.recipe_id, qty: Number(li.qty || 0), unit: (li.unit || '').toLowerCase(),
  })) : []
}

function buildRecipeDoc(body, existing) {
  const now = new Date().toISOString()
  return {
    id: existing?.id || uuidv4(),
    name: body.name,
    category: body.category || '',
    yield_qty: Number(body.yield_qty || 1),
    yield_unit: (body.yield_unit || 'piece').toLowerCase(),
    yield_label: body.yield_label || 'serving',
    notes: body.notes || '',
    barista_notes: body.barista_notes || '',
    kitchen_notes: body.kitchen_notes || '',
    prep_time_min: Number(body.prep_time_min || 0),
    cook_time_min: Number(body.cook_time_min || 0),
    ingredients: cleanIngredientLines(body.ingredients),
    packaging_items: cleanPackagingLines(body.packaging_items),
    sub_recipes: cleanSubrecipeLines(body.sub_recipes),
    packaging_cost: Number(body.packaging_cost || 0), // legacy scalar (still supported)
    labour_cost: Number(body.labour_cost || 0),
    wastage_pct: Number(body.wastage_pct || 0),
    selling_price: body.selling_price != null && body.selling_price !== '' ? Number(body.selling_price) : null,
    target_food_cost_pct: body.target_food_cost_pct != null && body.target_food_cost_pct !== '' ? Number(body.target_food_cost_pct) : null,
    status: body.status || 'active',
    created_at: existing?.created_at || now,
    updated_at: now,
  }
}

async function handler(request, { params }) {
  const path = ((await params)?.path || []).join('/')
  const method = request.method
  const db = await getDb()

  try {
    if (path === '' || path === 'health') return NextResponse.json({ ok: true, service: 'regulars-recipe-costing' })

    // ---------- Ingredients ----------
    if (path === 'ingredients') {
      if (method === 'GET') {
        const items = await db.collection('ingredients').find({}).sort({ updated_at: -1 }).toArray()
        return NextResponse.json(items.map((i) => ({ ...i, _id: undefined, ...computeIngredientDerived(i) })))
      }
      if (method === 'POST') {
        const body = await request.json(); const now = new Date().toISOString()
        const doc = { id: uuidv4(), name: body.name, category: body.category || '', supplier: body.supplier || '',
          purchase_qty: Number(body.purchase_qty), purchase_unit: (body.purchase_unit || '').toLowerCase(),
          purchase_price: Number(body.purchase_price), created_at: now, updated_at: now }
        await db.collection('ingredients').insertOne(doc)
        return NextResponse.json({ ...doc, _id: undefined, ...computeIngredientDerived(doc) })
      }
    }
    if (path.startsWith('ingredients/')) {
      const parts = path.split('/'); const id = parts[1]; const sub = parts[2]
      if (sub === 'usage' && method === 'GET') {
        const recipes = await db.collection('recipes').find({ 'ingredients.ingredient_id': id }).project({ id: 1, name: 1, category: 1 }).toArray()
        return NextResponse.json(recipes.map((r) => ({ ...r, _id: undefined })))
      }
      if (sub === 'duplicate' && method === 'POST') {
        const orig = await db.collection('ingredients').findOne({ id })
        if (!orig) return NextResponse.json({ error: 'Not found' }, { status: 404 })
        const now = new Date().toISOString()
        const doc = { ...orig, _id: undefined, id: uuidv4(), name: `${orig.name} (copy)`, created_at: now, updated_at: now }
        await db.collection('ingredients').insertOne(doc)
        return NextResponse.json({ ...doc, ...computeIngredientDerived(doc) })
      }
      if (method === 'PUT') {
        const body = await request.json()
        const update = { name: body.name, category: body.category || '', supplier: body.supplier || '',
          purchase_qty: Number(body.purchase_qty), purchase_unit: (body.purchase_unit || '').toLowerCase(),
          purchase_price: Number(body.purchase_price), updated_at: new Date().toISOString() }
        await db.collection('ingredients').updateOne({ id }, { $set: update })
        const doc = await db.collection('ingredients').findOne({ id })
        return NextResponse.json({ ...doc, _id: undefined, ...computeIngredientDerived(doc) })
      }
      if (method === 'DELETE') { await db.collection('ingredients').deleteOne({ id }); return NextResponse.json({ ok: true }) }
    }

    // ---------- Packaging ----------
    if (path === 'packaging') {
      if (method === 'GET') {
        const items = await db.collection('packaging').find({}).sort({ updated_at: -1 }).toArray()
        return NextResponse.json(items.map((p) => ({ ...p, _id: undefined, ...computePackagingDerived(p) })))
      }
      if (method === 'POST') {
        const body = await request.json(); const now = new Date().toISOString()
        const doc = { id: uuidv4(), name: body.name, category: body.category || '', supplier: body.supplier || '',
          purchase_qty: Number(body.purchase_qty), purchase_unit: 'piece',
          purchase_price: Number(body.purchase_price), created_at: now, updated_at: now }
        await db.collection('packaging').insertOne(doc)
        return NextResponse.json({ ...doc, _id: undefined, ...computePackagingDerived(doc) })
      }
    }
    if (path.startsWith('packaging/')) {
      const parts = path.split('/'); const id = parts[1]; const sub = parts[2]
      if (sub === 'duplicate' && method === 'POST') {
        const orig = await db.collection('packaging').findOne({ id })
        if (!orig) return NextResponse.json({ error: 'Not found' }, { status: 404 })
        const now = new Date().toISOString()
        const doc = { ...orig, _id: undefined, id: uuidv4(), name: `${orig.name} (copy)`, created_at: now, updated_at: now }
        await db.collection('packaging').insertOne(doc)
        return NextResponse.json({ ...doc, ...computePackagingDerived(doc) })
      }
      if (method === 'PUT') {
        const body = await request.json()
        const update = { name: body.name, category: body.category || '', supplier: body.supplier || '',
          purchase_qty: Number(body.purchase_qty), purchase_price: Number(body.purchase_price),
          purchase_unit: 'piece', updated_at: new Date().toISOString() }
        await db.collection('packaging').updateOne({ id }, { $set: update })
        const doc = await db.collection('packaging').findOne({ id })
        return NextResponse.json({ ...doc, _id: undefined, ...computePackagingDerived(doc) })
      }
      if (method === 'DELETE') { await db.collection('packaging').deleteOne({ id }); return NextResponse.json({ ok: true }) }
    }

    // ---------- Recipes ----------
    if (path === 'recipes') {
      if (method === 'GET') {
        const { ingredientMap, packagingMap, recipeMap, recipes } = await loadMaps(db)
        const enriched = recipes.map((r) => ({ ...r, _id: undefined, computed: computeRecipe(r, ingredientMap, packagingMap, recipeMap) }))
        enriched.sort((a, b) => (a.updated_at > b.updated_at ? -1 : 1))
        return NextResponse.json(enriched)
      }
      if (method === 'POST') {
        const body = await request.json(); const doc = buildRecipeDoc(body)
        await db.collection('recipes').insertOne(doc)
        const { ingredientMap, packagingMap, recipeMap } = await loadMaps(db)
        return NextResponse.json({ ...doc, _id: undefined, computed: computeRecipe(doc, ingredientMap, packagingMap, recipeMap) })
      }
    }
    if (path.startsWith('recipes/')) {
      const parts = path.split('/'); const id = parts[1]; const sub = parts[2]
      if (sub === 'duplicate' && method === 'POST') {
        const orig = await db.collection('recipes').findOne({ id })
        if (!orig) return NextResponse.json({ error: 'Not found' }, { status: 404 })
        const now = new Date().toISOString()
        const doc = { ...orig, _id: undefined, id: uuidv4(), name: `${orig.name} (copy)`, created_at: now, updated_at: now }
        await db.collection('recipes').insertOne(doc)
        const { ingredientMap, packagingMap, recipeMap } = await loadMaps(db)
        return NextResponse.json({ ...doc, computed: computeRecipe(doc, ingredientMap, packagingMap, recipeMap) })
      }
      if (sub === 'usage' && method === 'GET') {
        const recipes = await db.collection('recipes').find({ 'sub_recipes.recipe_id': id }).project({ id: 1, name: 1, category: 1 }).toArray()
        return NextResponse.json(recipes.map((r) => ({ ...r, _id: undefined })))
      }
      if (method === 'PUT') {
        const body = await request.json()
        const existing = await db.collection('recipes').findOne({ id })
        const doc = buildRecipeDoc({ ...body, id }, existing)
        // guard against self-reference
        doc.sub_recipes = (doc.sub_recipes || []).filter((s) => s.recipe_id !== id)
        await db.collection('recipes').updateOne({ id }, { $set: doc })
        const { ingredientMap, packagingMap, recipeMap } = await loadMaps(db)
        return NextResponse.json({ ...doc, computed: computeRecipe(doc, ingredientMap, packagingMap, recipeMap) })
      }
      if (method === 'DELETE') { await db.collection('recipes').deleteOne({ id }); return NextResponse.json({ ok: true }) }
    }

    // ---------- Seed defaults ----------
    if (path === 'seed/packaging' && method === 'POST') {
      const defaults = [
        { name: 'Paper Cup 8oz',  purchase_qty: 100, purchase_price: 300 },
        { name: 'Paper Cup 12oz', purchase_qty: 100, purchase_price: 380 },
        { name: 'Plastic Cup',    purchase_qty: 100, purchase_price: 220 },
        { name: 'Lid',            purchase_qty: 100, purchase_price: 180 },
        { name: 'Straw',          purchase_qty: 100, purchase_price: 90 },
        { name: 'Sleeve',         purchase_qty: 100, purchase_price: 120 },
        { name: 'Dessert Jar',    purchase_qty: 50,  purchase_price: 350 },
        { name: 'Ice Cream Cup',  purchase_qty: 100, purchase_price: 250 },
        { name: 'Waffle Tray',    purchase_qty: 50,  purchase_price: 275 },
        { name: 'Brownie Box',    purchase_qty: 50,  purchase_price: 400 },
        { name: 'Sandwich Box',   purchase_qty: 50,  purchase_price: 450 },
        { name: 'Fries Box',      purchase_qty: 100, purchase_price: 380 },
        { name: 'Spoon',          purchase_qty: 100, purchase_price: 80 },
        { name: 'Fork',           purchase_qty: 100, purchase_price: 80 },
        { name: 'Napkin',         purchase_qty: 100, purchase_price: 60 },
        { name: 'Sticker',        purchase_qty: 500, purchase_price: 250 },
        { name: 'Carry Bag',      purchase_qty: 100, purchase_price: 180 },
      ]
      const now = new Date().toISOString()
      const docs = defaults.map((d) => ({ id: uuidv4(), category: 'Packaging', supplier: '', purchase_unit: 'piece', created_at: now, updated_at: now, ...d }))
      await db.collection('packaging').insertMany(docs)
      return NextResponse.json({ inserted: docs.length })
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
