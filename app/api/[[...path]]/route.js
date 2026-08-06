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

// ---------- Units ----------
// Base units: 'g' (mass), 'ml' (volume), 'piece' (count)
// Cross-conversion between g and ml requires density (g/ml) on the source item.
const UNITS = {
  kg:    { base: 'g',     factor: 1000 },
  g:     { base: 'g',     factor: 1 },
  l:     { base: 'ml',    factor: 1000 },
  litre: { base: 'ml',    factor: 1000 },
  ml:    { base: 'ml',    factor: 1 },
  tsp:   { base: 'ml',    factor: 5 },
  tbsp:  { base: 'ml',    factor: 15 },
  shot:  { base: 'ml',    factor: 30 },
  scoop: { base: 'ml',    factor: 30 },
  piece: { base: 'piece', factor: 1 },
  pcs:   { base: 'piece', factor: 1 },
}
const unitInfo = (u) => UNITS[(u || '').toLowerCase()] || null

// Convert `qty` from `fromUnit` into a specific target base (g/ml/piece).
// Returns { qty, error? }. Uses density (g/ml) when crossing volume<->weight.
function convertQty(qty, fromUnit, targetBase, density) {
  const u = unitInfo(fromUnit)
  if (!u) return { error: 'Invalid unit' }
  const inOwnBase = Number(qty) * u.factor
  if (u.base === targetBase) return { qty: inOwnBase }
  // Cross conversion volume <-> weight requires density
  if (u.base === 'ml' && targetBase === 'g') {
    if (!density || density <= 0) return { error: 'Density required (g/ml) to convert volume → weight' }
    return { qty: inOwnBase * Number(density) }
  }
  if (u.base === 'g' && targetBase === 'ml') {
    if (!density || density <= 0) return { error: 'Density required (g/ml) to convert weight → volume' }
    return { qty: inOwnBase / Number(density) }
  }
  return { error: `Cannot convert ${u.base} to ${targetBase}` }
}

function computeIngredientDerived(ing) {
  const u = unitInfo(ing.purchase_unit)
  const qty = Number(ing.purchase_qty || 0)
  const price = Number(ing.purchase_price || 0)
  if (!u || !qty || !price) return { base_unit: null, cost_per_base: 0, cost_per_gram: null, cost_per_ml: null, cost_per_piece: null }
  const purchaseInBase = qty * u.factor
  const cost_per_base = price / purchaseInBase
  const density = Number(ing.density || 0) || null
  let cost_per_gram = null, cost_per_ml = null, cost_per_piece = null
  if (u.base === 'g') {
    cost_per_gram = cost_per_base
    if (density) cost_per_ml = cost_per_base * density // 1ml weighs density grams
  } else if (u.base === 'ml') {
    cost_per_ml = cost_per_base
    if (density) cost_per_gram = cost_per_base / density // 1g = 1/density ml
  } else if (u.base === 'piece') {
    cost_per_piece = cost_per_base
  }
  return { base_unit: u.base, cost_per_base, cost_per_gram, cost_per_ml, cost_per_piece, density }
}

function computePackagingDerived(p) {
  const qty = Number(p.purchase_qty || 0)
  const price = Number(p.purchase_price || 0)
  return { cost_per_piece: qty > 0 ? price / qty : 0 }
}

function computeRecipe(recipe, ingredientMap, packagingMap, recipeMap, seen = new Set()) {
  if (recipe.id && seen.has(recipe.id)) {
    return { total_cost: 0, cost_per_yield_unit: 0, cost_per_serving: 0, ingredients_cost: 0, packaging_cost: 0, subrecipe_cost: 0,
      labour_cost: 0, wastage_amt: 0, subtotal: 0, yield_qty: 1, lines: [], packaging_lines: [], subrecipe_lines: [],
      selling_price: null, target_food_cost_pct: null, food_cost_pct: null, gross_profit: null, gross_margin_pct: null,
      suggested_selling_price: null, error: 'Circular sub-recipe reference' }
  }
  const nextSeen = new Set(seen); if (recipe.id) nextSeen.add(recipe.id)

  const lines = (recipe.ingredients || []).map((li) => {
    const ing = ingredientMap[li.ingredient_id]
    if (!ing) return { ...li, ingredient_name: 'Unknown', line_cost: 0, error: 'Ingredient missing' }
    const purchaseU = unitInfo(ing.purchase_unit)
    if (!purchaseU) return { ...li, ingredient_name: ing.name, line_cost: 0, error: 'Invalid ingredient unit' }
    const cpb = Number(ing.purchase_price) / (Number(ing.purchase_qty) * purchaseU.factor)
    const conv = convertQty(li.qty, li.unit, purchaseU.base, ing.density)
    if (conv.error) return { ingredient_id: li.ingredient_id, ingredient_name: ing.name, qty: Number(li.qty), unit: li.unit, line_cost: 0, error: conv.error }
    return { ingredient_id: li.ingredient_id, ingredient_name: ing.name, qty: Number(li.qty), unit: li.unit,
      base_qty: conv.qty, base_unit: purchaseU.base, cost_per_base: cpb, line_cost: conv.qty * cpb }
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
    const conv = convertQty(li.qty, li.unit, yUnit, sub.density)
    if (conv.error) return { ...li, name: sub.name, line_cost: 0, error: conv.error }
    const subYieldQty = Math.max(Number(sub.yield_qty || 1), 1)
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
  const cost_per_serving = cost_per_yield_unit

  const selling_price = recipe.selling_price != null && recipe.selling_price !== '' ? Number(recipe.selling_price) : null
  const target = recipe.target_food_cost_pct != null && recipe.target_food_cost_pct !== '' ? Number(recipe.target_food_cost_pct) : null
  let food_cost_pct = null, gross_profit = null, gross_margin_pct = null, suggested_selling_price = null
  if (selling_price && selling_price > 0) {
    food_cost_pct = (cost_per_serving / selling_price) * 100
    gross_profit = selling_price - cost_per_serving
    gross_margin_pct = (gross_profit / selling_price) * 100
  }
  if (target && target > 0) suggested_selling_price = cost_per_serving / (target / 100)

  return { lines, packaging_lines, subrecipe_lines, ingredients_cost, packaging_cost, subrecipe_cost, labour_cost,
    wastage_pct, wastage_amt, subtotal, total_cost, yield_qty, yield_unit: recipe.yield_unit || 'piece',
    cost_per_yield_unit, cost_per_serving, selling_price, target_food_cost_pct: target,
    food_cost_pct, gross_profit, gross_margin_pct, suggested_selling_price }
}

async function loadMaps(db) {
  const [ingredients, packaging, recipes] = await Promise.all([
    db.collection('ingredients').find({}).toArray(),
    db.collection('packaging').find({}).toArray(),
    db.collection('recipes').find({}).toArray(),
  ])
  return {
    ingredients, packaging, recipes,
    ingredientMap: Object.fromEntries(ingredients.map((i) => [i.id, i])),
    packagingMap: Object.fromEntries(packaging.map((i) => [i.id, i])),
    recipeMap: Object.fromEntries(recipes.map((i) => [i.id, i])),
  }
}

const cleanIngredientLines = (arr) => Array.isArray(arr) ? arr.filter((li) => li && li.ingredient_id).map((li) => ({
  ingredient_id: li.ingredient_id, qty: Number(li.qty || 0), unit: (li.unit || '').toLowerCase(),
})) : []
const cleanPackagingLines = (arr) => Array.isArray(arr) ? arr.filter((li) => li && li.packaging_id).map((li) => ({
  packaging_id: li.packaging_id, qty: Number(li.qty || 0),
})) : []
const cleanSubrecipeLines = (arr) => Array.isArray(arr) ? arr.filter((li) => li && li.recipe_id).map((li) => ({
  recipe_id: li.recipe_id, qty: Number(li.qty || 0), unit: (li.unit || '').toLowerCase(),
})) : []

function buildIngredientDoc(body, existing) {
  const now = new Date().toISOString()
  return {
    id: existing?.id || uuidv4(),
    name: body.name,
    category: body.category || '',
    supplier: body.supplier || '',
    purchase_qty: Number(body.purchase_qty),
    purchase_unit: (body.purchase_unit || '').toLowerCase(),
    purchase_price: Number(body.purchase_price),
    recipe_unit: (body.recipe_unit || '').toLowerCase() || null,
    density: body.density != null && body.density !== '' ? Number(body.density) : null,
    created_at: existing?.created_at || now,
    updated_at: now,
  }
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
    density: body.density != null && body.density !== '' ? Number(body.density) : null,
    notes: body.notes || '',
    barista_notes: body.barista_notes || '',
    kitchen_notes: body.kitchen_notes || '',
    prep_time_min: Number(body.prep_time_min || 0),
    cook_time_min: Number(body.cook_time_min || 0),
    ingredients: cleanIngredientLines(body.ingredients),
    packaging_items: cleanPackagingLines(body.packaging_items),
    sub_recipes: cleanSubrecipeLines(body.sub_recipes),
    packaging_cost: Number(body.packaging_cost || 0),
    labour_cost: Number(body.labour_cost || 0),
    wastage_pct: Number(body.wastage_pct || 0),
    selling_price: body.selling_price != null && body.selling_price !== '' ? Number(body.selling_price) : null,
    target_food_cost_pct: body.target_food_cost_pct != null && body.target_food_cost_pct !== '' ? Number(body.target_food_cost_pct) : null,
    status: body.status || 'active',
    created_at: existing?.created_at || now,
    updated_at: now,
  }
}

const CATEGORY_TYPES = ['recipe', 'ingredient', 'packaging']
const CATEGORY_DEFAULTS = {
  recipe: ['Classics', 'Signature', 'Frappes', 'Thick Shakes', 'Tea', 'Coolers', 'Sundaes', 'Waffles', 'Sandwiches', 'Bites', 'Bakes'],
  ingredient: ['Coffee', 'Milk', 'Tea', 'Chocolate', 'Sauces', 'Syrups', 'Bakery', 'Ice Cream', 'Produce', 'Miscellaneous'],
  packaging: ['Cups', 'Lids', 'Boxes', 'Cutlery', 'Bags', 'Miscellaneous'],
}
const DEFAULT_PALETTE = ['#D6B78A', '#A5B4FC', '#86EFAC', '#FCD34D', '#FCA5A5', '#C4B5FD', '#67E8F9', '#F9A8D4']

async function ensureCategoriesSeeded(db, type) {
  if (!CATEGORY_TYPES.includes(type)) return
  const existing = await db.collection('categories').countDocuments({ type })
  if (existing > 0) return
  const now = new Date().toISOString()
  const docs = CATEGORY_DEFAULTS[type].map((name, i) => ({
    id: uuidv4(), type, name, color: DEFAULT_PALETTE[i % DEFAULT_PALETTE.length],
    order: i, is_default: true, created_at: now, updated_at: now,
  }))
  await db.collection('categories').insertMany(docs)
}

// Collection name for a category type (used for the rename/delete cascade)
const collectionForType = (type) => type === 'recipe' ? 'recipes' : type === 'ingredient' ? 'ingredients' : 'packaging'

async function categoryUsageCount(db, type, name) {
  const c = collectionForType(type)
  return db.collection(c).countDocuments({ category: name })
}

async function handler(request, { params }) {
  const resolved = await params
  const path = (resolved?.path || []).join('/')
  const method = request.method
  const db = await getDb()

  try {
    if (path === '' || path === 'health') return NextResponse.json({ ok: true, service: 'regulars-recipe-costing' })

    // ---------- Categories ----------
    if (path === 'categories') {
      if (method === 'GET') {
        const type = new URL(request.url).searchParams.get('type')
        if (type) {
          await ensureCategoriesSeeded(db, type)
          const rows = await db.collection('categories').find({ type }).sort({ order: 1, name: 1 }).toArray()
          // enrich with usage counts
          const enriched = await Promise.all(rows.map(async (r) => ({ ...r, _id: undefined, usage: await categoryUsageCount(db, type, r.name) })))
          return NextResponse.json(enriched)
        }
        // all types
        for (const t of CATEGORY_TYPES) await ensureCategoriesSeeded(db, t)
        const rows = await db.collection('categories').find({}).sort({ type: 1, order: 1 }).toArray()
        const enriched = await Promise.all(rows.map(async (r) => ({ ...r, _id: undefined, usage: await categoryUsageCount(db, r.type, r.name) })))
        return NextResponse.json(enriched)
      }
      if (method === 'POST') {
        const body = await request.json()
        if (!CATEGORY_TYPES.includes(body.type)) return NextResponse.json({ error: 'Invalid type' }, { status: 400 })
        if (!body.name || !String(body.name).trim()) return NextResponse.json({ error: 'Name required' }, { status: 400 })
        const dup = await db.collection('categories').findOne({ type: body.type, name: String(body.name).trim() })
        if (dup) return NextResponse.json({ error: 'A category with this name already exists' }, { status: 409 })
        const maxOrder = await db.collection('categories').find({ type: body.type }).sort({ order: -1 }).limit(1).toArray()
        const now = new Date().toISOString()
        const doc = {
          id: uuidv4(), type: body.type, name: String(body.name).trim(),
          color: body.color || DEFAULT_PALETTE[0],
          order: (maxOrder[0]?.order ?? -1) + 1, is_default: false,
          created_at: now, updated_at: now,
        }
        await db.collection('categories').insertOne(doc)
        return NextResponse.json({ ...doc, _id: undefined, usage: 0 })
      }
    }

    if (path === 'categories/reorder' && method === 'PUT') {
      const body = await request.json()
      if (!CATEGORY_TYPES.includes(body.type) || !Array.isArray(body.ordered_ids)) return NextResponse.json({ error: 'Invalid payload' }, { status: 400 })
      await Promise.all(body.ordered_ids.map((id, idx) =>
        db.collection('categories').updateOne({ id, type: body.type }, { $set: { order: idx, updated_at: new Date().toISOString() } })
      ))
      return NextResponse.json({ ok: true })
    }

    if (path.startsWith('categories/')) {
      const id = path.split('/')[1]
      const existing = await db.collection('categories').findOne({ id })
      if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })

      if (method === 'PUT') {
        const body = await request.json()
        const newName = body.name != null ? String(body.name).trim() : existing.name
        const newColor = body.color != null ? body.color : existing.color
        if (!newName) return NextResponse.json({ error: 'Name required' }, { status: 400 })
        // uniqueness check
        if (newName !== existing.name) {
          const dup = await db.collection('categories').findOne({ type: existing.type, name: newName })
          if (dup) return NextResponse.json({ error: 'A category with this name already exists' }, { status: 409 })
          // cascade rename to referenced collection
          const c = collectionForType(existing.type)
          await db.collection(c).updateMany({ category: existing.name }, { $set: { category: newName, updated_at: new Date().toISOString() } })
        }
        await db.collection('categories').updateOne({ id }, { $set: { name: newName, color: newColor, updated_at: new Date().toISOString() } })
        const updated = await db.collection('categories').findOne({ id })
        return NextResponse.json({ ...updated, _id: undefined, usage: await categoryUsageCount(db, updated.type, updated.name) })
      }

      if (method === 'DELETE') {
        const reassignTo = new URL(request.url).searchParams.get('reassign_to') // optional: another category name of same type
        const usage = await categoryUsageCount(db, existing.type, existing.name)
        if (usage > 0) {
          if (!reassignTo) return NextResponse.json({ error: `Category "${existing.name}" is used by ${usage} items. Provide reassign_to.`, usage }, { status: 409 })
          const c = collectionForType(existing.type)
          const targetVal = reassignTo === '__none__' ? '' : reassignTo
          await db.collection(c).updateMany({ category: existing.name }, { $set: { category: targetVal, updated_at: new Date().toISOString() } })
        }
        await db.collection('categories').deleteOne({ id })
        return NextResponse.json({ ok: true })
      }
    }

    // ---------- Ingredients ----------
    if (path === 'ingredients') {
      if (method === 'GET') {
        const items = await db.collection('ingredients').find({}).sort({ updated_at: -1 }).toArray()
        return NextResponse.json(items.map((i) => ({ ...i, _id: undefined, ...computeIngredientDerived(i) })))
      }
      if (method === 'POST') {
        const body = await request.json(); const doc = buildIngredientDoc(body)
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
        const existing = await db.collection('ingredients').findOne({ id })
        const doc = buildIngredientDoc({ ...body }, existing)
        await db.collection('ingredients').updateOne({ id }, { $set: doc })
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
