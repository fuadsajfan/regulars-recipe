'use client'

import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  ChefHat, Package, Box, BookOpen, LayoutDashboard, Tags, BarChart3, Settings as SettingsIcon,
  Plus, Search, Trash2, Pencil, Save, ArrowLeft, Sparkles, TrendingUp, Percent,
  AlertTriangle, IndianRupee, Loader2, X, Copy, Link2, Clock, Utensils, StickyNote,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import { Separator } from '@/components/ui/separator'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog'

const UNITS = ['kg', 'g', 'l', 'ml', 'tsp', 'tbsp', 'shot', 'scoop', 'piece']
const PURCHASE_UNITS = ['kg', 'g', 'l', 'ml', 'piece'] // ingredients are purchased in bulk units, not recipe portions
const YIELD_UNITS = [
  { v: 'piece', label: 'piece / serving' },
  { v: 'ml', label: 'ml (liquid)' },
  { v: 'g', label: 'g (solid)' },
]
const ING_CATEGORIES = ['Coffee', 'Milk', 'Tea', 'Chocolate', 'Sauces', 'Syrups', 'Bakery', 'Ice Cream', 'Produce', 'Miscellaneous']
const RECIPE_CATEGORIES = ['Classics', 'Signature', 'Frappes', 'Thick Shakes', 'Tea', 'Coolers', 'Sundaes', 'Waffles', 'Sandwiches', 'Bites', 'Bakes']
const PACK_CATEGORIES = ['Cups', 'Lids', 'Boxes', 'Cutlery', 'Bags', 'Miscellaneous']
const SCALE_OPTIONS = [1, 2, 5, 10, 25, 50, 100]

const NAV = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, soon: true },
  { key: 'ingredients', label: 'Ingredients', icon: Package },
  { key: 'packaging', label: 'Packaging', icon: Box },
  { key: 'recipes', label: 'Recipes', icon: BookOpen },
  { key: 'categories', label: 'Categories', icon: Tags },
  { key: 'cost', label: 'Cost Analysis', icon: BarChart3, soon: true },
  { key: 'settings', label: 'Settings', icon: SettingsIcon, soon: true },
]

const fmt = (n, d = 2) => n == null || Number.isNaN(Number(n)) ? '—' : Number(n).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d })
const rupees = (n, d = 2) => `₹${fmt(n, d)}`

// Unit factors (into base) and their base categories. Cross-conversion between g and ml requires density.
const FACTORS = { kg: 1000, g: 1, l: 1000, litre: 1000, ml: 1, tsp: 5, tbsp: 15, shot: 30, scoop: 30, piece: 1, pcs: 1 }
const BASES   = { kg: 'g',  g: 'g', l: 'ml',  litre: 'ml',   ml: 'ml', tsp: 'ml', tbsp: 'ml', shot: 'ml', scoop: 'ml', piece: 'piece', pcs: 'piece' }
const baseUnitFor = (u) => BASES[(u || '').toLowerCase()] || null

// Given the ingredient's purchase base and whether density is available, which recipe units are valid?
function compatibleUnitsFor(purchaseBase, hasDensity) {
  if (purchaseBase === 'piece') return ['piece']
  const mass = ['g', 'kg']
  const vol  = ['ml', 'l', 'tsp', 'tbsp', 'shot', 'scoop']
  if (purchaseBase === 'g')  return hasDensity ? [...mass, ...vol] : mass
  if (purchaseBase === 'ml') return hasDensity ? [...vol, ...mass] : vol
  return UNITS
}

// Convert qty from `fromUnit` into `targetBase` (g|ml|piece) using density (g/ml) if crossing.
// Returns { qty, error? }
function convertQty(qty, fromUnit, targetBase, density) {
  const u = (fromUnit || '').toLowerCase()
  const f = FACTORS[u], b = BASES[u]
  if (f == null || !b) return { error: 'Invalid unit' }
  const inOwnBase = Number(qty || 0) * f
  if (b === targetBase) return { qty: inOwnBase }
  if (b === 'ml' && targetBase === 'g') {
    if (!density || density <= 0) return { error: 'Density required (g/ml) to convert volume → weight' }
    return { qty: inOwnBase * Number(density) }
  }
  if (b === 'g' && targetBase === 'ml') {
    if (!density || density <= 0) return { error: 'Density required (g/ml) to convert weight → volume' }
    return { qty: inOwnBase / Number(density) }
  }
  return { error: `Cannot convert ${b} to ${targetBase}` }
}

function statusTone(fcp) {
  if (fcp == null) return { badge: 'border-border text-muted-foreground bg-secondary/50', text: 'text-muted-foreground', label: 'no price' }
  if (fcp <= 30) return { badge: 'border-emerald-500/40 text-emerald-400 bg-emerald-500/10', text: 'text-emerald-400', label: 'Healthy margin' }
  if (fcp <= 40) return { badge: 'border-orange-500/40 text-orange-400 bg-orange-500/10', text: 'text-orange-400', label: 'Review pricing' }
  return { badge: 'border-red-500/40 text-red-400 bg-red-500/10', text: 'text-red-400', label: 'Poor margin' }
}
function defaultUnitFor(ing) { if (!ing) return 'g'; if (ing.recipe_unit) return ing.recipe_unit; const b = baseUnitFor(ing.purchase_unit); return b || 'g' }

const Field = ({ label, children, className = '' }) => (
  <div className={`space-y-1.5 ${className}`}>
    <Label className="text-[12px] text-muted-foreground font-normal">{label}</Label>{children}
  </div>
)
const Row = ({ label, value, bold, accent }) => (
  <div className="flex items-center justify-between">
    <div className={`text-muted-foreground ${bold ? 'text-foreground' : ''}`}>{label}</div>
    <div className={`tabular-nums ${bold ? 'font-semibold' : ''} ${accent ? 'text-primary text-base' : ''}`}>{value}</div>
  </div>
)
const MiniStat = ({ icon: Icon, label, value, tone }) => (
  <div className="rounded-md border border-border bg-secondary/40 p-2">
    <div className="flex items-center gap-1 text-[10.5px] uppercase tracking-wider text-muted-foreground"><Icon className="w-3 h-3" /> {label}</div>
    <div className={`text-[13px] font-medium tabular-nums mt-0.5 ${tone || ''}`}>{value}</div>
  </div>
)
const Stat = ({ label, value }) => (
  <div className="rounded-lg border border-border bg-secondary/40 p-2.5">
    <div className="text-[10.5px] uppercase tracking-wider text-muted-foreground">{label}</div>
    <div className="text-[15px] font-medium tabular-nums mt-0.5">{value}</div>
  </div>
)

function App() {
  const [view, setView] = useState('ingredients')
  const [ingredients, setIngredients] = useState([])
  const [packaging, setPackaging] = useState([])
  const [recipes, setRecipes] = useState([])
  const [categories, setCategories] = useState([])
  const [loading, setLoading] = useState(true)
  const [editingRecipeId, setEditingRecipeId] = useState(null)
  const [ingredientDetail, setIngredientDetail] = useState(null)

  const refresh = async () => {
    try {
      const [i, p, r, c] = await Promise.all([
        fetch('/api/ingredients').then(r => r.json()),
        fetch('/api/packaging').then(r => r.json()),
        fetch('/api/recipes').then(r => r.json()),
        fetch('/api/categories').then(r => r.json()),
      ])
      setIngredients(Array.isArray(i) ? i : [])
      setPackaging(Array.isArray(p) ? p : [])
      setRecipes(Array.isArray(r) ? r : [])
      setCategories(Array.isArray(c) ? c : [])
    } catch (e) { toast.error('Failed to load data') }
    finally { setLoading(false) }
  }
  useEffect(() => { refresh() }, [])

  // Split categories by type — names only, ordered
  const catByType = useMemo(() => {
    const out = { recipe: [], ingredient: [], packaging: [] }
    for (const c of categories) if (out[c.type]) out[c.type].push(c)
    for (const k of Object.keys(out)) out[k].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    return out
  }, [categories])
  const recipeCategoryNames = useMemo(() => catByType.recipe.map(c => c.name), [catByType])
  const ingredientCategoryNames = useMemo(() => catByType.ingredient.map(c => c.name), [catByType])
  const packagingCategoryNames = useMemo(() => catByType.packaging.map(c => c.name), [catByType])
  const categoryColor = useMemo(() => {
    const m = {}; for (const c of categories) m[`${c.type}:${c.name}`] = c.color
    return m
  }, [categories])

  const seedAll = async () => {
    const demoIngredients = [
      { name: 'Whole Milk', category: 'Milk', supplier: 'Amul', purchase_qty: 1, purchase_unit: 'l', purchase_price: 68 },
      { name: 'Espresso Beans', category: 'Coffee', supplier: 'Blue Tokai', purchase_qty: 1, purchase_unit: 'kg', purchase_price: 1800 },
      { name: 'White Sugar', category: 'Miscellaneous', supplier: 'Local', purchase_qty: 5, purchase_unit: 'kg', purchase_price: 240 },
      { name: 'Vanilla Extract', category: 'Syrups', supplier: 'Nielsen', purchase_qty: 100, purchase_unit: 'ml', purchase_price: 450 },
      { name: 'Cocoa Powder', category: 'Chocolate', supplier: 'Callebaut', purchase_qty: 1, purchase_unit: 'kg', purchase_price: 950 },
      { name: 'Cream', category: 'Milk', supplier: 'Amul', purchase_qty: 1, purchase_unit: 'l', purchase_price: 190 },
    ]
    for (const ing of demoIngredients) await fetch('/api/ingredients', { method: 'POST', body: JSON.stringify(ing) })
    if (packaging.length === 0) await fetch('/api/seed/packaging', { method: 'POST' })
    toast.success('Demo data loaded')
    await refresh()
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex">
      <aside className="hidden md:flex md:w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
        <div className="p-5 flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-primary/15 border border-primary/30 flex items-center justify-center"><ChefHat className="w-4 h-4 text-primary" /></div>
          <div>
            <div className="text-[15px] font-semibold tracking-tight">Regulars</div>
            <div className="text-[11px] text-muted-foreground -mt-0.5">Recipe Costing</div>
          </div>
        </div>
        <Separator className="bg-sidebar-border" />
        <nav className="flex-1 p-3 space-y-1">
          {NAV.map((item) => {
            const Icon = item.icon; const active = view === item.key
            return (
              <button key={item.key} disabled={item.soon} onClick={() => !item.soon && setView(item.key)}
                className={['w-full flex items-center gap-3 px-3 py-2 rounded-lg text-[13.5px] transition-all',
                  active ? 'bg-primary/15 text-primary border border-primary/25' : 'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
                  item.soon ? 'opacity-40 cursor-not-allowed' : ''].join(' ')}>
                <Icon className="w-4 h-4" />
                <span className="flex-1 text-left">{item.label}</span>
                {item.soon && <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Soon</span>}
              </button>
            )
          })}
        </nav>
        <div className="p-3">
          <div className="rounded-lg border border-sidebar-border p-3 bg-sidebar-accent/40">
            <div className="text-[11px] text-muted-foreground">Sub-recipes</div>
            <div className="text-[12.5px] mt-0.5">Use a recipe inside another recipe — costs cascade automatically.</div>
          </div>
        </div>
      </aside>

      <main className="flex-1 min-w-0">
        <div className="sticky top-0 z-20 backdrop-blur-md bg-background/70 border-b border-border">
          <div className="px-6 h-14 flex items-center gap-3">
            <div className="md:hidden flex items-center gap-2"><ChefHat className="w-4 h-4 text-primary" /><span className="font-semibold">Regulars</span></div>
            <div className="flex-1" />
            {ingredients.length === 0 && !loading && (
              <Button variant="outline" size="sm" onClick={seedAll} className="border-primary/30 text-primary hover:bg-primary/10 hover:text-primary">
                <Sparkles className="w-3.5 h-3.5 mr-1.5" /> Load demo data
              </Button>
            )}
          </div>
        </div>

        <div className="p-6 md:p-8 max-w-[1400px] mx-auto">
          {loading ? (
            <div className="h-[60vh] flex items-center justify-center text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin mr-2" /> Loading…</div>
          ) : editingRecipeId !== null ? (
            <RecipeBuilder key={editingRecipeId} recipeId={editingRecipeId} recipes={recipes} ingredients={ingredients} packaging={packaging}
              recipeCategoryNames={recipeCategoryNames}
              onClose={() => setEditingRecipeId(null)} onSaved={async () => { await refresh() }} />
          ) : view === 'ingredients' ? (
            <IngredientsView ingredients={ingredients} recipes={recipes} onChange={refresh} onOpenDetail={setIngredientDetail}
              ingredientCategoryNames={ingredientCategoryNames} categoryColor={categoryColor} />
          ) : view === 'packaging' ? (
            <PackagingView packaging={packaging} onChange={refresh}
              packagingCategoryNames={packagingCategoryNames} categoryColor={categoryColor} />
          ) : view === 'recipes' ? (
            <RecipesView recipes={recipes} ingredients={ingredients} onOpen={(id) => setEditingRecipeId(id)} onNew={() => setEditingRecipeId('new')} onChange={refresh}
              recipeCategoryNames={recipeCategoryNames} categoryColor={categoryColor} />
          ) : view === 'categories' ? (
            <CategoriesView categories={categories} onChange={refresh} />
          ) : null}
        </div>
      </main>

      <IngredientDetailDialog ingredient={ingredientDetail} recipes={recipes} onOpenChange={(v) => !v && setIngredientDetail(null)} onOpenRecipe={(id) => { setIngredientDetail(null); setEditingRecipeId(id) }} />
    </div>
  )
}

/* =============== INGREDIENTS =============== */
function IngredientsView({ ingredients, recipes, onChange, onOpenDetail, ingredientCategoryNames, categoryColor }) {
  const catList = (ingredientCategoryNames && ingredientCategoryNames.length) ? ingredientCategoryNames : ING_CATEGORIES
  const [query, setQuery] = useState('')
  const [openDialog, setOpenDialog] = useState(false)
  const [editing, setEditing] = useState(null)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return ingredients
    return ingredients.filter((i) => [i.name, i.category, i.supplier].filter(Boolean).some((s) => s.toLowerCase().includes(q)))
  }, [ingredients, query])

  const remove = async (id) => { await fetch(`/api/ingredients/${id}`, { method: 'DELETE' }); toast.success('Ingredient deleted'); onChange() }
  const duplicate = async (id) => { await fetch(`/api/ingredients/${id}/duplicate`, { method: 'POST' }); toast.success('Ingredient duplicated'); onChange() }

  const usageCount = (id) => recipes.filter((r) => (r.ingredients || []).some((li) => li.ingredient_id === id)).length

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Ingredients</h1>
          <p className="text-muted-foreground text-sm mt-1">Everything you buy — priced per gram, ml, or piece automatically.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search…" className="pl-8 w-64 bg-card" />
          </div>
          <Button onClick={() => { setEditing(null); setOpenDialog(true) }} className="bg-primary text-primary-foreground hover:bg-primary/90">
            <Plus className="w-4 h-4 mr-1.5" /> New Ingredient
          </Button>
        </div>
      </div>

      <Card className="bg-card border-border card-elevated overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-[11.5px] uppercase tracking-wider text-muted-foreground bg-secondary/50">
              <tr>
                <th className="text-left font-medium px-5 py-3">Ingredient</th>
                <th className="text-left font-medium px-5 py-3">Category</th>
                <th className="text-left font-medium px-5 py-3">Supplier</th>
                <th className="text-right font-medium px-5 py-3">Purchase</th>
                <th className="text-right font-medium px-5 py-3">Cost / gram</th>
                <th className="text-right font-medium px-5 py-3">Cost / ml</th>
                <th className="text-right font-medium px-5 py-3">Cost / piece</th>
                <th className="text-right font-medium px-5 py-3">Used in</th>
                <th className="px-5 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={9} className="px-5 py-16 text-center text-muted-foreground">
                  <Package className="w-8 h-8 mx-auto mb-3 opacity-40" />
                  No ingredients yet. Click <span className="text-primary">New Ingredient</span> or <span className="text-primary">Load demo data</span>.
                </td></tr>
              ) : filtered.map((ing) => (
                <tr key={ing.id} className="border-t border-border hover:bg-secondary/30 transition-colors cursor-pointer" onClick={() => onOpenDetail(ing)}>
                  <td className="px-5 py-3.5 font-medium">{ing.name}</td>
                  <td className="px-5 py-3.5">{ing.category ? (
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-secondary text-muted-foreground text-xs">
                      <span className="w-1.5 h-1.5 rounded-full" style={{ background: categoryColor?.[`ingredient:${ing.category}`] || '#666' }} />
                      {ing.category}
                    </span>) : <span className="text-muted-foreground">—</span>}</td>
                  <td className="px-5 py-3.5 text-muted-foreground">{ing.supplier || '—'}</td>
                  <td className="px-5 py-3.5 text-right tabular-nums">{rupees(ing.purchase_price)} <span className="text-muted-foreground text-xs">/ {fmt(ing.purchase_qty, 0)} {ing.purchase_unit}</span></td>
                  <td className="px-5 py-3.5 text-right tabular-nums text-primary">{ing.cost_per_gram != null ? rupees(ing.cost_per_gram, 4) : '—'}</td>
                  <td className="px-5 py-3.5 text-right tabular-nums text-primary">{ing.cost_per_ml != null ? rupees(ing.cost_per_ml, 4) : '—'}</td>
                  <td className="px-5 py-3.5 text-right tabular-nums text-primary">{ing.cost_per_piece != null ? rupees(ing.cost_per_piece, 4) : '—'}</td>
                  <td className="px-5 py-3.5 text-right"><Badge variant="outline" className="border-border text-muted-foreground font-normal">{usageCount(ing.id)} {usageCount(ing.id) === 1 ? 'recipe' : 'recipes'}</Badge></td>
                  <td className="px-5 py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center justify-end gap-0.5">
                      <Button size="icon" variant="ghost" className="h-8 w-8" title="Duplicate" onClick={() => duplicate(ing.id)}><Copy className="w-3.5 h-3.5" /></Button>
                      <Button size="icon" variant="ghost" className="h-8 w-8" title="Edit" onClick={() => { setEditing(ing); setOpenDialog(true) }}><Pencil className="w-3.5 h-3.5" /></Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button size="icon" variant="ghost" className="h-8 w-8 hover:text-destructive" title="Delete"><Trash2 className="w-3.5 h-3.5" /></Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent className="bg-card border-border">
                          <AlertDialogHeader><AlertDialogTitle>Delete “{ing.name}”?</AlertDialogTitle>
                            <AlertDialogDescription>Recipes using this ingredient will show an error until re-linked.</AlertDialogDescription></AlertDialogHeader>
                          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction onClick={() => remove(ing.id)} className="bg-destructive hover:bg-destructive/90">Delete</AlertDialogAction></AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <IngredientDialog open={openDialog} onOpenChange={setOpenDialog} editing={editing} onSaved={async () => { setOpenDialog(false); await onChange() }} catList={catList} categoryColor={categoryColor} />
    </div>
  )
}

function IngredientDialog({ open, onOpenChange, editing, onSaved, catList = ING_CATEGORIES, categoryColor = {} }) {
  const [form, setForm] = useState({ name: '', category: '', supplier: '', purchase_qty: '', purchase_unit: 'kg', purchase_price: '', density: '', recipe_unit: '' })
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) {
      if (editing) setForm({ name: editing.name || '', category: editing.category || '', supplier: editing.supplier || '',
        purchase_qty: editing.purchase_qty ?? '', purchase_unit: editing.purchase_unit || 'kg', purchase_price: editing.purchase_price ?? '',
        density: editing.density ?? '', recipe_unit: editing.recipe_unit || '' })
      else setForm({ name: '', category: '', supplier: '', purchase_qty: '', purchase_unit: 'kg', purchase_price: '', density: '', recipe_unit: '' })
    }
  }, [open, editing])

  const derived = useMemo(() => {
    const qty = Number(form.purchase_qty), price = Number(form.purchase_price)
    if (!qty || !price || !FACTORS[form.purchase_unit]) return null
    const purchaseBase = BASES[form.purchase_unit]
    const cpb = price / (qty * FACTORS[form.purchase_unit])
    const density = form.density !== '' ? Number(form.density) : null
    let cpg = null, cpm = null
    if (purchaseBase === 'g') { cpg = cpb; if (density > 0) cpm = cpb * density }
    else if (purchaseBase === 'ml') { cpm = cpb; if (density > 0) cpg = cpb / density }
    return { cpb, base: purchaseBase, cpg, cpm, density }
  }, [form])

  const hasDensity = form.density !== '' && Number(form.density) > 0
  const purchaseBase = BASES[form.purchase_unit]
  const recipeUnitOptions = purchaseBase === 'piece' ? ['piece'] : (hasDensity ? ['g', 'kg', 'ml', 'l', 'tsp', 'tbsp', 'shot', 'scoop'] : purchaseBase === 'g' ? ['g', 'kg'] : ['ml', 'l', 'tsp', 'tbsp', 'shot', 'scoop'])

  const save = async () => {
    if (!form.name || !form.purchase_qty || !form.purchase_price) { toast.error('Fill name, quantity and price'); return }
    setSaving(true)
    try {
      const url = editing ? `/api/ingredients/${editing.id}` : '/api/ingredients'
      const method = editing ? 'PUT' : 'POST'
      const res = await fetch(url, { method, body: JSON.stringify(form) })
      if (!res.ok) throw new Error('Save failed')
      toast.success(editing ? 'Ingredient updated — all recipes re-costed' : 'Ingredient added')
      onSaved()
    } catch (e) { toast.error(String(e.message || e)) } finally { setSaving(false) }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card border-border sm:max-w-[560px] max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{editing ? 'Edit ingredient' : 'New ingredient'}</DialogTitle></DialogHeader>
        <div className="space-y-4 py-2">
          <Field label="Ingredient name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Whole Milk" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Category">
              <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>{catList.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field label="Supplier"><Input value={form.supplier} onChange={(e) => setForm({ ...form, supplier: e.target.value })} placeholder="e.g. Amul" /></Field>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Purchase qty"><Input type="number" step="any" value={form.purchase_qty} onChange={(e) => setForm({ ...form, purchase_qty: e.target.value })} /></Field>
            <Field label="Purchase unit">
              <Select value={form.purchase_unit} onValueChange={(v) => setForm({ ...form, purchase_unit: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{PURCHASE_UNITS.map((u) => <SelectItem key={u} value={u}>{u}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field label="Purchase price (₹)"><Input type="number" step="any" value={form.purchase_price} onChange={(e) => setForm({ ...form, purchase_price: e.target.value })} /></Field>
          </div>

          {purchaseBase !== 'piece' && (
            <div className="grid grid-cols-2 gap-3">
              <Field label={<span>Density <span className="text-muted-foreground/70">(g/ml, optional)</span></span>}>
                <Input type="number" step="0.01" value={form.density} onChange={(e) => setForm({ ...form, density: e.target.value })} placeholder="e.g. 1.03 for milk" />
              </Field>
              <Field label="Recipe measurement unit">
                <Select value={form.recipe_unit || ''} onValueChange={(v) => setForm({ ...form, recipe_unit: v === '__none__' ? '' : v })}>
                  <SelectTrigger><SelectValue placeholder="Auto (base unit)" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Auto (base unit)</SelectItem>
                    {recipeUnitOptions.map((u) => <SelectItem key={u} value={u}>{u}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
            </div>
          )}

          {derived && (
            <div className="rounded-lg border border-primary/25 bg-primary/5 p-3 space-y-1.5">
              <div className="flex items-center gap-2 text-[12px] text-primary/90"><Sparkles className="w-3.5 h-3.5" /> Auto-calculated cost</div>
              <div className={`grid ${purchaseBase === 'piece' ? 'grid-cols-1' : 'grid-cols-2'} gap-3 text-sm tabular-nums`}>
                {purchaseBase !== 'ml' && derived.cpg != null && (
                  <div><div className="text-[10.5px] uppercase text-muted-foreground tracking-wider">per gram</div><div className="text-primary font-medium">{rupees(derived.cpg, 4)}</div></div>
                )}
                {purchaseBase === 'ml' && (
                  <div><div className="text-[10.5px] uppercase text-muted-foreground tracking-wider">per ml</div><div className="text-primary font-medium">{rupees(derived.cpm, 4)}</div></div>
                )}
                {purchaseBase === 'g' && derived.cpm != null && (
                  <div><div className="text-[10.5px] uppercase text-muted-foreground tracking-wider">per ml <span className="text-[9px] text-muted-foreground">(via density)</span></div><div className="text-primary font-medium">{rupees(derived.cpm, 4)}</div></div>
                )}
                {purchaseBase === 'ml' && derived.cpg != null && (
                  <div><div className="text-[10.5px] uppercase text-muted-foreground tracking-wider">per gram <span className="text-[9px] text-muted-foreground">(via density)</span></div><div className="text-primary font-medium">{rupees(derived.cpg, 4)}</div></div>
                )}
                {purchaseBase === 'piece' && (
                  <div><div className="text-[10.5px] uppercase text-muted-foreground tracking-wider">per piece</div><div className="text-primary font-medium">{rupees(derived.cpb, 4)}</div></div>
                )}
              </div>
              {!derived.density && purchaseBase !== 'piece' && (
                <div className="text-[11px] text-muted-foreground pt-1">💡 Add density to enable both g and ml pricing (needed for volume↔weight recipe conversions).</div>
              )}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving} className="bg-primary text-primary-foreground hover:bg-primary/90">
            {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function IngredientDetailDialog({ ingredient, recipes, onOpenChange, onOpenRecipe }) {
  const usedIn = useMemo(() => {
    if (!ingredient) return []
    return recipes.filter((r) => (r.ingredients || []).some((li) => li.ingredient_id === ingredient.id))
  }, [ingredient, recipes])

  return (
    <Dialog open={!!ingredient} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card border-border sm:max-w-[560px]">
        {ingredient && (<>
          <DialogHeader>
            <DialogTitle>{ingredient.name}</DialogTitle>
            <DialogDescription>{ingredient.category || 'Uncategorized'} · {ingredient.supplier || 'No supplier'}</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 py-2">
            <Stat label="Purchase" value={`${rupees(ingredient.purchase_price)} / ${fmt(ingredient.purchase_qty, 0)} ${ingredient.purchase_unit}`} />
            <Stat label="Cost / g" value={ingredient.cost_per_gram != null ? rupees(ingredient.cost_per_gram, 4) : '—'} />
            <Stat label="Cost / ml" value={ingredient.cost_per_ml != null ? rupees(ingredient.cost_per_ml, 4) : '—'} />
            <Stat label="Cost / piece" value={ingredient.cost_per_piece != null ? rupees(ingredient.cost_per_piece, 4) : '—'} />
          </div>
          <Separator />
          <div className="space-y-2">
            <div className="text-[12.5px] font-medium">Used in {usedIn.length} recipe{usedIn.length === 1 ? '' : 's'}</div>
            {usedIn.length === 0 ? (
              <div className="text-sm text-muted-foreground py-4 text-center border border-dashed border-border rounded-lg">Not used yet.</div>
            ) : (
              <div className="max-h-64 overflow-y-auto space-y-1">
                {usedIn.map((r) => {
                  const line = (r.ingredients || []).find((li) => li.ingredient_id === ingredient.id)
                  return (
                    <button key={r.id} onClick={() => onOpenRecipe(r.id)} className="w-full flex items-center justify-between px-3 py-2 rounded-md hover:bg-secondary/60 border border-transparent hover:border-border transition-colors">
                      <div className="text-left">
                        <div className="text-sm font-medium">{r.name}</div>
                        <div className="text-[11px] text-muted-foreground">{r.category || 'Uncategorized'}</div>
                      </div>
                      <div className="text-xs text-muted-foreground">{line?.qty} {line?.unit}</div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </>)}
      </DialogContent>
    </Dialog>
  )
}

/* =============== PACKAGING =============== */
function PackagingView({ packaging, onChange, packagingCategoryNames, categoryColor }) {
  const catList = (packagingCategoryNames && packagingCategoryNames.length) ? packagingCategoryNames : PACK_CATEGORIES
  const [query, setQuery] = useState('')
  const [openDialog, setOpenDialog] = useState(false)
  const [editing, setEditing] = useState(null)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return packaging
    return packaging.filter((i) => [i.name, i.category, i.supplier].filter(Boolean).some((s) => s.toLowerCase().includes(q)))
  }, [packaging, query])

  const remove = async (id) => { await fetch(`/api/packaging/${id}`, { method: 'DELETE' }); toast.success('Packaging deleted'); onChange() }
  const duplicate = async (id) => { await fetch(`/api/packaging/${id}/duplicate`, { method: 'POST' }); toast.success('Packaging duplicated'); onChange() }
  const seed = async () => { await fetch('/api/seed/packaging', { method: 'POST' }); toast.success('Default packaging items loaded'); onChange() }

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Packaging</h1>
          <p className="text-muted-foreground text-sm mt-1">Cups, lids, boxes, cutlery — priced per piece automatically.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search…" className="pl-8 w-64 bg-card" />
          </div>
          {packaging.length === 0 && (
            <Button variant="outline" size="sm" onClick={seed} className="border-primary/30 text-primary hover:bg-primary/10 hover:text-primary">
              <Sparkles className="w-3.5 h-3.5 mr-1.5" /> Load defaults
            </Button>
          )}
          <Button onClick={() => { setEditing(null); setOpenDialog(true) }} className="bg-primary text-primary-foreground hover:bg-primary/90">
            <Plus className="w-4 h-4 mr-1.5" /> New Packaging
          </Button>
        </div>
      </div>

      <Card className="bg-card border-border card-elevated overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-[11.5px] uppercase tracking-wider text-muted-foreground bg-secondary/50">
              <tr>
                <th className="text-left font-medium px-5 py-3">Item</th>
                <th className="text-left font-medium px-5 py-3">Category</th>
                <th className="text-left font-medium px-5 py-3">Supplier</th>
                <th className="text-right font-medium px-5 py-3">Purchase</th>
                <th className="text-right font-medium px-5 py-3">Cost / piece</th>
                <th className="text-right font-medium px-5 py-3">Updated</th>
                <th className="px-5 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={7} className="px-5 py-16 text-center text-muted-foreground">
                  <Box className="w-8 h-8 mx-auto mb-3 opacity-40" />
                  No packaging items yet. Click <span className="text-primary">Load defaults</span> to add the 17 common items.
                </td></tr>
              ) : filtered.map((p) => (
                <tr key={p.id} className="border-t border-border hover:bg-secondary/30 transition-colors">
                  <td className="px-5 py-3.5 font-medium">{p.name}</td>
                  <td className="px-5 py-3.5"><Badge variant="secondary" className="bg-secondary text-muted-foreground border-0 font-normal">{p.category || '—'}</Badge></td>
                  <td className="px-5 py-3.5 text-muted-foreground">{p.supplier || '—'}</td>
                  <td className="px-5 py-3.5 text-right tabular-nums">{rupees(p.purchase_price)} <span className="text-muted-foreground text-xs">/ {fmt(p.purchase_qty, 0)} pcs</span></td>
                  <td className="px-5 py-3.5 text-right tabular-nums text-primary">{rupees(p.cost_per_piece, 4)}</td>
                  <td className="px-5 py-3.5 text-right text-muted-foreground text-xs">{new Date(p.updated_at).toLocaleDateString('en-IN')}</td>
                  <td className="px-5 py-3.5 text-right">
                    <div className="flex items-center justify-end gap-0.5">
                      <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => duplicate(p.id)}><Copy className="w-3.5 h-3.5" /></Button>
                      <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => { setEditing(p); setOpenDialog(true) }}><Pencil className="w-3.5 h-3.5" /></Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild><Button size="icon" variant="ghost" className="h-8 w-8 hover:text-destructive"><Trash2 className="w-3.5 h-3.5" /></Button></AlertDialogTrigger>
                        <AlertDialogContent className="bg-card border-border">
                          <AlertDialogHeader><AlertDialogTitle>Delete “{p.name}”?</AlertDialogTitle></AlertDialogHeader>
                          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction onClick={() => remove(p.id)} className="bg-destructive hover:bg-destructive/90">Delete</AlertDialogAction></AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <PackagingDialog open={openDialog} onOpenChange={setOpenDialog} editing={editing} onSaved={async () => { setOpenDialog(false); await onChange() }} catList={catList} />
    </div>
  )
}

function PackagingDialog({ open, onOpenChange, editing, onSaved, catList = PACK_CATEGORIES }) {
  const [form, setForm] = useState({ name: '', category: 'Packaging', supplier: '', purchase_qty: '', purchase_price: '' })
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) {
      if (editing) setForm({ name: editing.name || '', category: editing.category || 'Packaging', supplier: editing.supplier || '',
        purchase_qty: editing.purchase_qty ?? '', purchase_price: editing.purchase_price ?? '' })
      else setForm({ name: '', category: 'Packaging', supplier: '', purchase_qty: '', purchase_price: '' })
    }
  }, [open, editing])

  const derived = useMemo(() => {
    const qty = Number(form.purchase_qty), price = Number(form.purchase_price)
    if (!qty || !price) return null
    return price / qty
  }, [form])

  const save = async () => {
    if (!form.name || !form.purchase_qty || !form.purchase_price) { toast.error('Fill name, quantity and price'); return }
    setSaving(true)
    try {
      const url = editing ? `/api/packaging/${editing.id}` : '/api/packaging'
      const method = editing ? 'PUT' : 'POST'
      const res = await fetch(url, { method, body: JSON.stringify(form) })
      if (!res.ok) throw new Error('Save failed')
      toast.success(editing ? 'Packaging updated — all recipes re-costed' : 'Packaging added')
      onSaved()
    } catch (e) { toast.error(String(e.message || e)) } finally { setSaving(false) }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card border-border sm:max-w-[520px]">
        <DialogHeader><DialogTitle>{editing ? 'Edit packaging' : 'New packaging'}</DialogTitle></DialogHeader>
        <div className="space-y-4 py-2">
          <Field label="Item name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Paper Cup 12oz" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Category">
              <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>{catList.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field label="Supplier"><Input value={form.supplier} onChange={(e) => setForm({ ...form, supplier: e.target.value })} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Purchase qty (pieces)"><Input type="number" step="any" value={form.purchase_qty} onChange={(e) => setForm({ ...form, purchase_qty: e.target.value })} /></Field>
            <Field label="Price (₹)"><Input type="number" step="any" value={form.purchase_price} onChange={(e) => setForm({ ...form, purchase_price: e.target.value })} /></Field>
          </div>
          {derived && (
            <div className="rounded-lg border border-primary/25 bg-primary/5 p-3 flex items-center gap-3">
              <Sparkles className="w-4 h-4 text-primary" />
              <div className="text-sm"><span className="text-muted-foreground">Auto-calculated:</span> <span className="text-primary font-medium">{rupees(derived, 4)}</span> <span className="text-muted-foreground">per piece</span></div>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving} className="bg-primary text-primary-foreground hover:bg-primary/90">
            {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/* =============== RECIPES LIST =============== */
function RecipesView({ recipes, ingredients, onOpen, onNew, onChange, recipeCategoryNames, categoryColor }) {
  const catList = (recipeCategoryNames && recipeCategoryNames.length) ? recipeCategoryNames : RECIPE_CATEGORIES
  const [query, setQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    let list = recipes
    if (categoryFilter !== 'all') list = list.filter((r) => r.category === categoryFilter)
    if (q) list = list.filter((r) => (r.name || '').toLowerCase().includes(q) || (r.category || '').toLowerCase().includes(q))
    return list
  }, [recipes, query, categoryFilter])

  const remove = async (id) => { await fetch(`/api/recipes/${id}`, { method: 'DELETE' }); toast.success('Recipe deleted'); onChange() }
  const duplicate = async (id) => { await fetch(`/api/recipes/${id}/duplicate`, { method: 'POST' }); toast.success('Recipe duplicated'); onChange() }

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Recipes</h1>
          <p className="text-muted-foreground text-sm mt-1">Build recipes — sub-recipes and packaging roll up automatically.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search recipes…" className="pl-8 w-56 bg-card" />
          </div>
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="w-40 bg-card"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              {catList.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button onClick={onNew} disabled={ingredients.length === 0} className="bg-primary text-primary-foreground hover:bg-primary/90">
            <Plus className="w-4 h-4 mr-1.5" /> New Recipe
          </Button>
        </div>
      </div>

      {ingredients.length === 0 ? (
        <Card className="bg-card border-border card-elevated"><CardContent className="py-16 text-center text-muted-foreground">Add ingredients first, then come back to build recipes.</CardContent></Card>
      ) : filtered.length === 0 ? (
        <Card className="bg-card border-border card-elevated"><CardContent className="py-16 text-center text-muted-foreground"><BookOpen className="w-8 h-8 mx-auto mb-3 opacity-40" />No recipes match — try clearing filters or click <span className="text-primary">New Recipe</span>.</CardContent></Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((r) => {
            const c = r.computed || {}
            const fcp = c.food_cost_pct; const tone = statusTone(fcp)
            const target = r.target_food_cost_pct
            const overTarget = target && fcp != null && fcp > target
            return (
              <Card key={r.id} className="bg-card border-border card-elevated hover:border-primary/40 transition-all cursor-pointer group" onClick={() => onOpen(r.id)}>
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <CardTitle className="text-[15.5px] font-semibold group-hover:text-primary transition-colors">{r.name}</CardTitle>
                        {r.category && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-secondary text-muted-foreground text-[10.5px]">
                            <span className="w-1.5 h-1.5 rounded-full" style={{ background: categoryColor?.[`recipe:${r.category}`] || '#666' }} />
                            {r.category}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground mt-1">Yields {r.yield_qty} {r.yield_unit === 'piece' ? (r.yield_label || 'serving') : r.yield_unit}</div>
                    </div>
                    <Badge variant="outline" className={`border ${tone.badge} shrink-0`}>{fcp != null ? `${fmt(fcp, 1)}%` : 'No price'}</Badge>
                  </div>
                  {overTarget && (<div className="mt-2 text-[11px] text-orange-400 inline-flex items-center gap-1"><AlertTriangle className="w-3 h-3" /> Above target ({target}%) — review pricing</div>)}
                </CardHeader>
                <CardContent className="pt-0 space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <Stat label={r.yield_unit === 'piece' ? 'Cost / serving' : `Cost / ${r.yield_unit}`} value={rupees(c.cost_per_serving || 0, r.yield_unit === 'piece' ? 2 : 4)} />
                    <Stat label="Menu price" value={c.selling_price ? rupees(c.selling_price) : '—'} />
                    <Stat label="Gross profit" value={c.gross_profit != null ? rupees(c.gross_profit) : '—'} />
                    <Stat label="Margin" value={c.gross_margin_pct != null ? `${fmt(c.gross_margin_pct, 1)}%` : '—'} />
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <div className="text-[11px] text-muted-foreground">Updated {new Date(r.updated_at).toLocaleDateString('en-IN')}</div>
                    <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                      <Button size="icon" variant="ghost" className="h-7 w-7" title="Duplicate" onClick={() => duplicate(r.id)}><Copy className="w-3.5 h-3.5" /></Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button size="icon" variant="ghost" className="h-7 w-7 hover:text-destructive" title="Delete"><Trash2 className="w-3.5 h-3.5" /></Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent className="bg-card border-border">
                          <AlertDialogHeader><AlertDialogTitle>Delete “{r.name}”?</AlertDialogTitle></AlertDialogHeader>
                          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction onClick={() => remove(r.id)} className="bg-destructive hover:bg-destructive/90">Delete</AlertDialogAction></AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}

/* =============== RECIPE BUILDER =============== */
function RecipeBuilder({ recipeId, recipes, ingredients, packaging, onClose, onSaved, recipeCategoryNames }) {
  const catList = (recipeCategoryNames && recipeCategoryNames.length) ? recipeCategoryNames : RECIPE_CATEGORIES
  const existing = recipeId !== 'new' ? recipes.find((r) => r.id === recipeId) : null

  const [form, setForm] = useState(() => existing ? {
    id: existing.id, name: existing.name || '', category: existing.category || '',
    yield_qty: existing.yield_qty || 1, yield_unit: existing.yield_unit || 'piece', yield_label: existing.yield_label || 'serving',
    density: existing.density ?? '',
    notes: existing.notes || '', barista_notes: existing.barista_notes || '', kitchen_notes: existing.kitchen_notes || '',
    prep_time_min: existing.prep_time_min || 0, cook_time_min: existing.cook_time_min || 0,
    ingredients: existing.ingredients || [], packaging_items: existing.packaging_items || [], sub_recipes: existing.sub_recipes || [],
    labour_cost: existing.labour_cost || 0, wastage_pct: existing.wastage_pct || 0,
    selling_price: existing.selling_price ?? '', target_food_cost_pct: existing.target_food_cost_pct ?? 30,
  } : {
    id: null, name: '', category: '', yield_qty: 1, yield_unit: 'piece', yield_label: 'serving', density: '',
    notes: '', barista_notes: '', kitchen_notes: '', prep_time_min: 0, cook_time_min: 0,
    ingredients: [], packaging_items: [], sub_recipes: [],
    labour_cost: 0, wastage_pct: 0, selling_price: '', target_food_cost_pct: 30,
  })

  const [priceMode, setPriceMode] = useState('selling')
  const [saving, setSaving] = useState(false)
  const [scale, setScale] = useState(1)
  const [notesTab, setNotesTab] = useState('prep')

  const ingredientMap = useMemo(() => Object.fromEntries(ingredients.map((i) => [i.id, i])), [ingredients])
  const packagingMap = useMemo(() => Object.fromEntries(packaging.map((p) => [p.id, p])), [packaging])
  const recipeMap = useMemo(() => Object.fromEntries(recipes.map((r) => [r.id, r])), [recipes])

  // Live compute (mirrors backend logic)
  const computed = useMemo(() => {
    const computeOne = (rec, seen = new Set()) => {
      if (rec.id && seen.has(rec.id)) return { total_cost: 0, error: 'cycle' }
      const ns = new Set(seen); if (rec.id) ns.add(rec.id)

      const lines = (rec.ingredients || []).map((li) => {
        const ing = ingredientMap[li.ingredient_id]
        if (!ing) return { ...li, name: '—', line_cost: 0, error: 'Choose ingredient' }
        const purchaseB = BASES[ing.purchase_unit]
        const f = FACTORS[ing.purchase_unit]
        if (!purchaseB || !f) return { ...li, name: ing.name, line_cost: 0, error: 'Invalid ingredient unit' }
        const cpb = Number(ing.purchase_price) / (Number(ing.purchase_qty) * f)
        const conv = convertQty(li.qty, li.unit, purchaseB, ing.density)
        if (conv.error) return { ...li, name: ing.name, line_cost: 0, error: conv.error }
        return { ...li, name: ing.name, line_cost: conv.qty * cpb }
      })
      const pkgLines = (rec.packaging_items || []).map((li) => {
        const p = packagingMap[li.packaging_id]
        if (!p) return { ...li, name: '—', line_cost: 0, error: 'Choose item' }
        const cpp = Number(p.purchase_price) / Number(p.purchase_qty || 1)
        return { ...li, name: p.name, cost_per_piece: cpp, line_cost: Number(li.qty || 0) * cpp }
      })
      const subLines = (rec.sub_recipes || []).map((li) => {
        const sub = recipeMap[li.recipe_id]
        if (!sub) return { ...li, name: '—', line_cost: 0, error: 'Choose recipe' }
        const subC = computeOne(sub, ns)
        if (subC.error) return { ...li, name: sub.name, line_cost: 0, error: subC.error }
        const yU = (sub.yield_unit || 'piece').toLowerCase()
        const conv = convertQty(li.qty, li.unit, yU, sub.density)
        if (conv.error) return { ...li, name: sub.name, line_cost: 0, error: conv.error }
        const subYQ = Math.max(Number(sub.yield_qty || 1), 1)
        const cpu = subC.total_cost / subYQ
        return { ...li, name: sub.name, line_cost: conv.qty * cpu }
      })
      const ing_cost = lines.reduce((s, l) => s + (l.line_cost || 0), 0)
      const pkg_cost = pkgLines.reduce((s, l) => s + (l.line_cost || 0), 0)
      const sub_cost = subLines.reduce((s, l) => s + (l.line_cost || 0), 0)
      const subtotal = ing_cost + pkg_cost + sub_cost + Number(rec.labour_cost || 0)
      const wastage_amt = subtotal * (Number(rec.wastage_pct || 0) / 100)
      const total_cost = subtotal + wastage_amt
      const yq = Math.max(Number(rec.yield_qty || 1), 1)
      const cost_per_serving = total_cost / yq
      return { lines, pkgLines, subLines, ing_cost, pkg_cost, sub_cost, subtotal, wastage_amt, total_cost, cost_per_serving }
    }
    const c = computeOne(form)
    const sp = form.selling_price !== '' ? Number(form.selling_price) : null
    const tgt = form.target_food_cost_pct !== '' ? Number(form.target_food_cost_pct) : null
    let food_cost_pct = null, gross_profit = null, gross_margin_pct = null, suggested_selling_price = null
    if (sp && sp > 0) {
      food_cost_pct = (c.cost_per_serving / sp) * 100
      gross_profit = sp - c.cost_per_serving
      gross_margin_pct = (gross_profit / sp) * 100
    }
    if (tgt && tgt > 0) suggested_selling_price = c.cost_per_serving / (tgt / 100)
    return { ...c, food_cost_pct, gross_profit, gross_margin_pct, suggested_selling_price }
  }, [form, ingredientMap, packagingMap, recipeMap])

  const addIngLine = () => setForm((f) => ({ ...f, ingredients: [...f.ingredients, { ingredient_id: ingredients[0]?.id || '', qty: 0, unit: defaultUnitFor(ingredients[0]) }] }))
  const removeIngLine = (i) => setForm((f) => ({ ...f, ingredients: f.ingredients.filter((_, x) => x !== i) }))
  const updateIngLine = (i, patch) => setForm((f) => ({ ...f, ingredients: f.ingredients.map((li, x) => x === i ? { ...li, ...patch } : li) }))

  const addPkgLine = () => { if (packaging.length === 0) { toast.error('Add packaging items in the Packaging tab first'); return } setForm((f) => ({ ...f, packaging_items: [...f.packaging_items, { packaging_id: packaging[0].id, qty: 1 }] })) }
  const removePkgLine = (i) => setForm((f) => ({ ...f, packaging_items: f.packaging_items.filter((_, x) => x !== i) }))
  const updatePkgLine = (i, patch) => setForm((f) => ({ ...f, packaging_items: f.packaging_items.map((li, x) => x === i ? { ...li, ...patch } : li) }))

  const otherRecipes = recipes.filter((r) => r.id !== form.id)
  const addSubLine = () => {
    if (otherRecipes.length === 0) { toast.error('You need at least one other recipe to use as a sub-recipe'); return }
    const first = otherRecipes[0]
    setForm((f) => ({ ...f, sub_recipes: [...f.sub_recipes, { recipe_id: first.id, qty: 0, unit: first.yield_unit || 'piece' }] }))
  }
  const removeSubLine = (i) => setForm((f) => ({ ...f, sub_recipes: f.sub_recipes.filter((_, x) => x !== i) }))
  const updateSubLine = (i, patch) => setForm((f) => ({ ...f, sub_recipes: f.sub_recipes.map((li, x) => x === i ? { ...li, ...patch } : li) }))

  const save = async () => {
    if (!form.name) { toast.error('Recipe needs a name'); return }
    if (form.ingredients.length === 0 && form.sub_recipes.length === 0) { toast.error('Add at least one ingredient or sub-recipe'); return }
    setSaving(true)
    try {
      const url = form.id ? `/api/recipes/${form.id}` : '/api/recipes'
      const method = form.id ? 'PUT' : 'POST'
      const payload = { ...form, selling_price: form.selling_price === '' ? null : form.selling_price }
      const res = await fetch(url, { method, body: JSON.stringify(payload) })
      if (!res.ok) throw new Error('Save failed')
      const saved = await res.json()
      setForm((f) => ({ ...f, id: saved.id }))
      toast.success('Recipe saved')
      await onSaved()
    } catch (e) { toast.error(String(e.message || e)) } finally { setSaving(false) }
  }

  const duplicate = async () => {
    if (!form.id) { toast.error('Save first'); return }
    const res = await fetch(`/api/recipes/${form.id}/duplicate`, { method: 'POST' })
    const d = await res.json()
    toast.success('Recipe duplicated')
    await onSaved()
    // switch to the duplicated one
    onClose()
  }

  const useSuggested = () => {
    if (computed.suggested_selling_price) {
      setForm((f) => ({ ...f, selling_price: Number(computed.suggested_selling_price.toFixed(2)) }))
      setPriceMode('selling')
      toast.success('Applied suggested selling price')
    }
  }

  const tone = statusTone(computed.food_cost_pct)
  const totalTime = Number(form.prep_time_min || 0) + Number(form.cook_time_min || 0)

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={onClose} className="h-9 w-9"><ArrowLeft className="w-4 h-4" /></Button>
          <div>
            <div className="text-xs text-muted-foreground">{form.id ? 'Editing recipe' : 'New recipe'}</div>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Recipe name"
              className="text-xl md:text-2xl font-semibold h-auto p-0 bg-transparent border-0 focus-visible:ring-0 shadow-none" />
          </div>
        </div>
        <div className="flex items-center gap-2">
          {form.id && <Button variant="outline" onClick={duplicate}><Copy className="w-4 h-4 mr-2" /> Duplicate</Button>}
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving} className="bg-primary text-primary-foreground hover:bg-primary/90">
            {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />} Save recipe
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-5">
          {/* Details */}
          <Card className="bg-card border-border card-elevated">
            <CardHeader className="pb-3"><CardTitle className="text-[15px]">Details</CardTitle></CardHeader>
            <CardContent className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Field label="Category">
                <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                  <SelectTrigger><SelectValue placeholder="Category" /></SelectTrigger>
                  <SelectContent>{catList.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field label="Yield qty"><Input type="number" step="any" value={form.yield_qty} onChange={(e) => setForm({ ...form, yield_qty: e.target.value })} /></Field>
              <Field label="Yield unit">
                <Select value={form.yield_unit} onValueChange={(v) => setForm({ ...form, yield_unit: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{YIELD_UNITS.map((u) => <SelectItem key={u.v} value={u.v}>{u.label}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field label={form.yield_unit === 'piece' ? 'Serving label (e.g. brownies)' : 'Product name'}>
                <Input value={form.yield_label} onChange={(e) => setForm({ ...form, yield_label: e.target.value })} placeholder={form.yield_unit === 'piece' ? 'serving' : 'sauce'} />
              </Field>
              <Field label="Prep time (min)"><Input type="number" step="1" value={form.prep_time_min} onChange={(e) => setForm({ ...form, prep_time_min: e.target.value })} /></Field>
              <Field label="Cook time (min)"><Input type="number" step="1" value={form.cook_time_min} onChange={(e) => setForm({ ...form, cook_time_min: e.target.value })} /></Field>
              <Field label="Total time"><div className="h-9 px-3 flex items-center rounded-md border border-border bg-secondary/40 text-sm tabular-nums text-muted-foreground"><Clock className="w-3.5 h-3.5 mr-2" /> {totalTime} min</div></Field>
              <Field label="Wastage %"><Input type="number" step="any" value={form.wastage_pct} onChange={(e) => setForm({ ...form, wastage_pct: e.target.value })} /></Field>
              {form.yield_unit !== 'piece' && (
                <Field label={<span className="inline-flex items-center gap-1">Density (g/ml, optional)<span className="text-[10px] text-muted-foreground">— for sub-recipe cross-conv.</span></span>}>
                  <Input type="number" step="0.01" value={form.density} onChange={(e) => setForm({ ...form, density: e.target.value })} placeholder="e.g. 1.25" />
                </Field>
              )}
            </CardContent>
          </Card>

          {/* Ingredients */}
          <Card className="bg-card border-border card-elevated">
            <CardHeader className="pb-3 flex flex-row items-center justify-between">
              <div className="flex items-center gap-3">
                <CardTitle className="text-[15px]">Ingredients</CardTitle>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-muted-foreground">Scale view:</span>
                  <div className="inline-flex rounded-md border border-border p-0.5 bg-secondary/30">
                    {SCALE_OPTIONS.map((s) => (
                      <button key={s} onClick={() => setScale(s)} className={`px-2 py-0.5 text-[11px] rounded ${scale === s ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:text-foreground'}`}>{s}×</button>
                    ))}
                  </div>
                </div>
              </div>
              <Button size="sm" variant="outline" onClick={addIngLine}><Plus className="w-3.5 h-3.5 mr-1.5" /> Add ingredient</Button>
            </CardHeader>
            <CardContent className="space-y-2">
              {form.ingredients.length === 0 && (
                <div className="text-sm text-muted-foreground py-6 text-center border border-dashed border-border rounded-lg">No ingredients — click <span className="text-primary">Add ingredient</span>.</div>
              )}
              {form.ingredients.map((li, idx) => {
                const ing = ingredientMap[li.ingredient_id]
                const compat = ing ? compatibleUnitsFor(baseUnitFor(ing.purchase_unit), Number(ing.density) > 0) : UNITS
                const line = computed.lines?.[idx] || {}
                const scaledQty = Number(li.qty || 0) * scale
                return (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-start">
                    <div className="col-span-5">
                      <Select value={li.ingredient_id} onValueChange={(v) => { const n = ingredientMap[v]; updateIngLine(idx, { ingredient_id: v, unit: defaultUnitFor(n) }) }}>
                        <SelectTrigger><SelectValue placeholder="Select ingredient" /></SelectTrigger>
                        <SelectContent>{ingredients.map((i) => (<SelectItem key={i.id} value={i.id}>{i.name} <span className="text-muted-foreground text-xs ml-1">({i.purchase_unit})</span></SelectItem>))}</SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-2">
                      <Input type="number" step="any" placeholder="Qty" value={scale === 1 ? li.qty : scaledQty} onChange={(e) => updateIngLine(idx, { qty: Number(e.target.value) / scale })} className={scale !== 1 ? 'border-primary/30 text-primary' : ''} />
                    </div>
                    <div className="col-span-2">
                      <Select value={li.unit} onValueChange={(v) => updateIngLine(idx, { unit: v })}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>{compat.map((u) => <SelectItem key={u} value={u}>{u}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-3 flex items-center gap-1">
                      <div className="flex-1 text-right tabular-nums text-sm px-2 py-2">
                        {line.error ? (<span className="text-red-400 text-xs inline-flex items-center gap-1"><AlertTriangle className="w-3 h-3" /> {line.error}</span>)
                          : (<span className="text-primary font-medium">{rupees(line.line_cost || 0)}</span>)}
                      </div>
                      <Button size="icon" variant="ghost" className="h-8 w-8 hover:text-destructive" onClick={() => removeIngLine(idx)}><X className="w-3.5 h-3.5" /></Button>
                    </div>
                  </div>
                )
              })}
              {scale !== 1 && form.ingredients.length > 0 && (
                <div className="text-[11px] text-primary/80 mt-2 inline-flex items-center gap-1.5"><Sparkles className="w-3 h-3" /> Showing quantities scaled to {scale}× — saved recipe stays at 1×.</div>
              )}
            </CardContent>
          </Card>

          {/* Sub-recipes */}
          <Card className="bg-card border-border card-elevated">
            <CardHeader className="pb-3 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-[15px] flex items-center gap-2"><Link2 className="w-4 h-4 text-primary" /> Sub-recipes</CardTitle>
                <div className="text-[11px] text-muted-foreground mt-0.5">Use another recipe (like Vanilla Syrup) as an ingredient. Costs cascade automatically.</div>
              </div>
              <Button size="sm" variant="outline" onClick={addSubLine} disabled={otherRecipes.length === 0}><Plus className="w-3.5 h-3.5 mr-1.5" /> Add sub-recipe</Button>
            </CardHeader>
            <CardContent className="space-y-2">
              {form.sub_recipes.length === 0 && (
                <div className="text-sm text-muted-foreground py-4 text-center border border-dashed border-border rounded-lg">
                  {otherRecipes.length === 0 ? 'Create another recipe first (e.g. Vanilla Syrup, Chocolate Sauce), then link it here.' : 'No sub-recipes yet.'}
                </div>
              )}
              {form.sub_recipes.map((li, idx) => {
                const sub = recipeMap[li.recipe_id]
                const yU = sub?.yield_unit || 'piece'
                const compat = compatibleUnitsFor(yU, Number(sub?.density) > 0)
                const line = computed.subLines?.[idx] || {}
                return (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-start">
                    <div className="col-span-5">
                      <Select value={li.recipe_id} onValueChange={(v) => { const n = recipeMap[v]; updateSubLine(idx, { recipe_id: v, unit: n?.yield_unit || 'piece' }) }}>
                        <SelectTrigger><SelectValue placeholder="Select recipe" /></SelectTrigger>
                        <SelectContent>{otherRecipes.map((r) => (<SelectItem key={r.id} value={r.id}>{r.name} <span className="text-muted-foreground text-xs ml-1">(yields {r.yield_qty} {r.yield_unit})</span></SelectItem>))}</SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-2"><Input type="number" step="any" placeholder="Qty" value={li.qty} onChange={(e) => updateSubLine(idx, { qty: e.target.value })} /></div>
                    <div className="col-span-2">
                      <Select value={li.unit} onValueChange={(v) => updateSubLine(idx, { unit: v })}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>{compat.map((u) => <SelectItem key={u} value={u}>{u}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-3 flex items-center gap-1">
                      <div className="flex-1 text-right tabular-nums text-sm px-2 py-2">
                        {line.error ? (<span className="text-red-400 text-xs inline-flex items-center gap-1"><AlertTriangle className="w-3 h-3" /> {line.error}</span>)
                          : (<span className="text-primary font-medium">{rupees(line.line_cost || 0)}</span>)}
                      </div>
                      <Button size="icon" variant="ghost" className="h-8 w-8 hover:text-destructive" onClick={() => removeSubLine(idx)}><X className="w-3.5 h-3.5" /></Button>
                    </div>
                  </div>
                )
              })}
            </CardContent>
          </Card>

          {/* Packaging */}
          <Card className="bg-card border-border card-elevated">
            <CardHeader className="pb-3 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-[15px] flex items-center gap-2"><Box className="w-4 h-4 text-primary" /> Packaging</CardTitle>
                <div className="text-[11px] text-muted-foreground mt-0.5">Pick from the Packaging library — priced per piece automatically.</div>
              </div>
              <Button size="sm" variant="outline" onClick={addPkgLine} disabled={packaging.length === 0}><Plus className="w-3.5 h-3.5 mr-1.5" /> Add packaging</Button>
            </CardHeader>
            <CardContent className="space-y-2">
              {form.packaging_items.length === 0 && (
                <div className="text-sm text-muted-foreground py-4 text-center border border-dashed border-border rounded-lg">
                  {packaging.length === 0 ? 'Add packaging items in the Packaging tab first.' : 'No packaging yet — click Add packaging.'}
                </div>
              )}
              {form.packaging_items.map((li, idx) => {
                const line = computed.pkgLines?.[idx] || {}
                return (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-start">
                    <div className="col-span-7">
                      <Select value={li.packaging_id} onValueChange={(v) => updatePkgLine(idx, { packaging_id: v })}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>{packaging.map((p) => (<SelectItem key={p.id} value={p.id}>{p.name} <span className="text-muted-foreground text-xs ml-1">({rupees(p.cost_per_piece, 4)}/pc)</span></SelectItem>))}</SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-2"><Input type="number" step="1" placeholder="Qty" value={li.qty} onChange={(e) => updatePkgLine(idx, { qty: e.target.value })} /></div>
                    <div className="col-span-3 flex items-center gap-1">
                      <div className="flex-1 text-right tabular-nums text-sm px-2 py-2">
                        {line.error ? (<span className="text-red-400 text-xs">{line.error}</span>) : (<span className="text-primary font-medium">{rupees(line.line_cost || 0)}</span>)}
                      </div>
                      <Button size="icon" variant="ghost" className="h-8 w-8 hover:text-destructive" onClick={() => removePkgLine(idx)}><X className="w-3.5 h-3.5" /></Button>
                    </div>
                  </div>
                )
              })}
            </CardContent>
          </Card>

          {/* Notes */}
          <Card className="bg-card border-border card-elevated">
            <CardHeader className="pb-2"><CardTitle className="text-[15px]">Notes</CardTitle></CardHeader>
            <CardContent>
              <Tabs value={notesTab} onValueChange={setNotesTab}>
                <TabsList className="bg-secondary/40">
                  <TabsTrigger value="prep" className="data-[state=active]:bg-primary/15 data-[state=active]:text-primary"><StickyNote className="w-3.5 h-3.5 mr-1.5" /> Preparation</TabsTrigger>
                  <TabsTrigger value="barista" className="data-[state=active]:bg-primary/15 data-[state=active]:text-primary"><Utensils className="w-3.5 h-3.5 mr-1.5" /> Barista</TabsTrigger>
                  <TabsTrigger value="kitchen" className="data-[state=active]:bg-primary/15 data-[state=active]:text-primary"><ChefHat className="w-3.5 h-3.5 mr-1.5" /> Kitchen</TabsTrigger>
                </TabsList>
                <TabsContent value="prep" className="mt-3"><Textarea rows={4} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="How to prepare — steps, method, tips…" /></TabsContent>
                <TabsContent value="barista" className="mt-3"><Textarea rows={4} value={form.barista_notes} onChange={(e) => setForm({ ...form, barista_notes: e.target.value })} placeholder="Barista-specific notes — pull time, milk texture, presentation…" /></TabsContent>
                <TabsContent value="kitchen" className="mt-3"><Textarea rows={4} value={form.kitchen_notes} onChange={(e) => setForm({ ...form, kitchen_notes: e.target.value })} placeholder="Kitchen-specific notes — oven temps, plating, cross-checks…" /></TabsContent>
              </Tabs>

              <div className="mt-4">
                <Field label="Labour cost (₹, optional)"><Input type="number" step="any" value={form.labour_cost} onChange={(e) => setForm({ ...form, labour_cost: e.target.value })} /></Field>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right: Live Summary */}
        <div className="space-y-5">
          <Card className="bg-card border-border card-elevated sticky top-20">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-[15px]">Cost summary</CardTitle>
                <Badge variant="outline" className={`border ${tone.badge}`}>
                  {computed.food_cost_pct != null ? `${fmt(computed.food_cost_pct, 1)}% · ${tone.label}` : 'set a price'}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5 text-sm">
                <Row label="Ingredients" value={rupees(computed.ing_cost)} />
                <Row label="Sub-recipes" value={rupees(computed.sub_cost)} />
                <Row label="Packaging" value={rupees(computed.pkg_cost)} />
                <Row label="Labour" value={rupees(form.labour_cost || 0)} />
                <Row label={`Wastage (${fmt(form.wastage_pct || 0, 0)}%)`} value={rupees(computed.wastage_amt)} />
                <Separator className="my-2" />
                <Row label="Total batch cost" value={rupees(computed.total_cost)} bold />
                <Row label={form.yield_unit === 'piece' ? `Cost per ${form.yield_label || 'serving'}` : `Cost per ${form.yield_unit}`} value={rupees(computed.cost_per_serving, form.yield_unit === 'piece' ? 2 : 4)} bold accent />
              </div>

              <Separator />

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-[12.5px] font-medium">Menu pricing</div>
                  <div className="inline-flex rounded-md border border-border p-0.5 bg-secondary/30">
                    <button onClick={() => setPriceMode('selling')} className={`px-2.5 py-1 text-[11.5px] rounded ${priceMode === 'selling' ? 'bg-primary/15 text-primary' : 'text-muted-foreground'}`}>Set price</button>
                    <button onClick={() => setPriceMode('target')} className={`px-2.5 py-1 text-[11.5px] rounded ${priceMode === 'target' ? 'bg-primary/15 text-primary' : 'text-muted-foreground'}`}>Set food cost %</button>
                  </div>
                </div>
                <Field label="Target food cost %"><Input type="number" step="any" value={form.target_food_cost_pct} onChange={(e) => setForm({ ...form, target_food_cost_pct: e.target.value })} /></Field>

                {priceMode === 'selling' ? (
                  <Field label="Current menu price (₹)">
                    <Input type="number" step="any" value={form.selling_price} onChange={(e) => setForm({ ...form, selling_price: e.target.value })} placeholder="e.g. 180" />
                  </Field>
                ) : (
                  <div className="rounded-lg border border-primary/25 bg-primary/5 p-3 flex items-center justify-between">
                    <div>
                      <div className="text-[11px] text-muted-foreground">Suggested selling price</div>
                      <div className="text-lg font-semibold text-primary tabular-nums">{computed.suggested_selling_price ? rupees(computed.suggested_selling_price) : '—'}</div>
                    </div>
                    <Button size="sm" onClick={useSuggested} className="bg-primary text-primary-foreground hover:bg-primary/90">Use</Button>
                  </div>
                )}

                {form.selling_price !== '' && (
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <MiniStat icon={Percent} label="Food cost" value={computed.food_cost_pct != null ? `${fmt(computed.food_cost_pct, 1)}%` : '—'} tone={tone.text} />
                    <MiniStat icon={TrendingUp} label="Gross profit" value={computed.gross_profit != null ? rupees(computed.gross_profit) : '—'} />
                    <MiniStat icon={IndianRupee} label="Margin" value={computed.gross_margin_pct != null ? `${fmt(computed.gross_margin_pct, 1)}%` : '—'} />
                  </div>
                )}

                <div className={`text-[12px] px-3 py-2 rounded-md border ${tone.badge}`}>
                  {computed.food_cost_pct == null ? 'Enter a selling price or target food cost % to see margins.' :
                    computed.food_cost_pct <= 30 ? '🟢 Healthy Margin — good pricing.' :
                    computed.food_cost_pct <= 40 ? '🟡 Review Pricing — margin is thin, consider a small bump or cost cut.' :
                    '🔴 Poor Margin — recipe is losing money. Revise pricing or reduce costs.'}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

/* =============== CATEGORIES =============== */
function CategoriesView({ categories, onChange }) {
  const [tab, setTab] = useState('recipe')
  const [openDialog, setOpenDialog] = useState(false)
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)

  const byType = useMemo(() => {
    const out = { recipe: [], ingredient: [], packaging: [] }
    for (const c of categories) if (out[c.type]) out[c.type].push(c)
    for (const k of Object.keys(out)) out[k].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    return out
  }, [categories])

  const active = byType[tab] || []
  const typeLabels = { recipe: 'Recipe Categories', ingredient: 'Ingredient Categories', packaging: 'Packaging Categories' }
  const typeHints  = { recipe: 'Group your menu items — Classics, Signature, Frappes, etc.', ingredient: 'Group what you buy — Coffee, Milk, Sauces, etc.', packaging: 'Group packaging items — Cups, Lids, Boxes, etc.' }

  const move = async (id, dir) => {
    const idx = active.findIndex(c => c.id === id)
    const swap = dir === 'up' ? idx - 1 : idx + 1
    if (swap < 0 || swap >= active.length) return
    const arr = [...active]
    const [x] = arr.splice(idx, 1); arr.splice(swap, 0, x)
    await fetch('/api/categories/reorder', { method: 'PUT', body: JSON.stringify({ type: tab, ordered_ids: arr.map(c => c.id) }) })
    await onChange()
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Categories</h1>
          <p className="text-muted-foreground text-sm mt-1">Rename, recolour, reorder or add your own. Changes ripple through every recipe and ingredient instantly.</p>
        </div>
        <Button onClick={() => { setEditing(null); setOpenDialog(true) }} className="bg-primary text-primary-foreground hover:bg-primary/90">
          <Plus className="w-4 h-4 mr-1.5" /> New Category
        </Button>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="bg-secondary/40">
          <TabsTrigger value="recipe" className="data-[state=active]:bg-primary/15 data-[state=active]:text-primary">Recipe</TabsTrigger>
          <TabsTrigger value="ingredient" className="data-[state=active]:bg-primary/15 data-[state=active]:text-primary">Ingredient</TabsTrigger>
          <TabsTrigger value="packaging" className="data-[state=active]:bg-primary/15 data-[state=active]:text-primary">Packaging</TabsTrigger>
        </TabsList>

        {CATEGORY_TYPES.map((t) => (
          <TabsContent key={t} value={t} className="mt-4">
            <Card className="bg-card border-border card-elevated overflow-hidden">
              <CardHeader className="pb-3">
                <CardTitle className="text-[15px]">{typeLabels[t]}</CardTitle>
                <div className="text-[12.5px] text-muted-foreground">{typeHints[t]}</div>
              </CardHeader>
              <CardContent className="p-0">
                <table className="w-full text-sm">
                  <thead className="text-[11.5px] uppercase tracking-wider text-muted-foreground bg-secondary/50">
                    <tr>
                      <th className="text-left font-medium px-5 py-3 w-16">Order</th>
                      <th className="text-left font-medium px-5 py-3">Name</th>
                      <th className="text-left font-medium px-5 py-3">Colour</th>
                      <th className="text-right font-medium px-5 py-3">Items in use</th>
                      <th className="px-5 py-3"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {(byType[t] || []).length === 0 ? (
                      <tr><td colSpan={5} className="px-5 py-14 text-center text-muted-foreground">No categories yet.</td></tr>
                    ) : byType[t].map((c, idx) => (
                      <tr key={c.id} className="border-t border-border hover:bg-secondary/30 transition-colors">
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-0.5">
                            <Button size="icon" variant="ghost" className="h-6 w-6" disabled={idx === 0} onClick={() => move(c.id, 'up')} title="Move up"><span aria-hidden>↑</span></Button>
                            <Button size="icon" variant="ghost" className="h-6 w-6" disabled={idx === byType[t].length - 1} onClick={() => move(c.id, 'down')} title="Move down"><span aria-hidden>↓</span></Button>
                          </div>
                        </td>
                        <td className="px-5 py-3 font-medium">
                          <span className="inline-flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full" style={{ background: c.color }} />
                            {c.name}
                            {c.is_default && <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Default</span>}
                          </span>
                        </td>
                        <td className="px-5 py-3">
                          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                            <span className="w-4 h-4 rounded-md border border-border" style={{ background: c.color }} /> {c.color}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right">
                          <Badge variant="outline" className="border-border text-muted-foreground font-normal">{c.usage} {c.usage === 1 ? 'item' : 'items'}</Badge>
                        </td>
                        <td className="px-5 py-3 text-right">
                          <div className="flex items-center justify-end gap-0.5">
                            <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => { setEditing(c); setOpenDialog(true) }}><Pencil className="w-3.5 h-3.5" /></Button>
                            <Button size="icon" variant="ghost" className="h-8 w-8 hover:text-destructive" onClick={() => setDeleting(c)}><Trash2 className="w-3.5 h-3.5" /></Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>
        ))}
      </Tabs>

      <CategoryDialog open={openDialog} onOpenChange={setOpenDialog} editing={editing} type={tab} onSaved={async () => { setOpenDialog(false); await onChange() }} />
      <DeleteCategoryDialog category={deleting} siblings={active} onClose={() => setDeleting(null)} onDeleted={onChange} />
    </div>
  )
}

const CATEGORY_TYPES = ['recipe', 'ingredient', 'packaging']
const COLOR_PALETTE = ['#D6B78A', '#A5B4FC', '#86EFAC', '#FCD34D', '#FCA5A5', '#C4B5FD', '#67E8F9', '#F9A8D4']

function CategoryDialog({ open, onOpenChange, editing, type, onSaved }) {
  const [form, setForm] = useState({ name: '', color: COLOR_PALETTE[0] })
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) {
      if (editing) setForm({ name: editing.name || '', color: editing.color || COLOR_PALETTE[0] })
      else setForm({ name: '', color: COLOR_PALETTE[0] })
    }
  }, [open, editing])

  const save = async () => {
    if (!form.name.trim()) { toast.error('Name required'); return }
    setSaving(true)
    try {
      const url = editing ? `/api/categories/${editing.id}` : '/api/categories'
      const method = editing ? 'PUT' : 'POST'
      const payload = editing ? { name: form.name, color: form.color } : { type, name: form.name, color: form.color }
      const res = await fetch(url, { method, body: JSON.stringify(payload) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Save failed')
      toast.success(editing ? 'Category updated — items using it were renamed automatically' : 'Category added')
      onSaved()
    } catch (e) { toast.error(String(e.message || e)) } finally { setSaving(false) }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card border-border sm:max-w-[440px]">
        <DialogHeader><DialogTitle>{editing ? `Edit ${editing.type} category` : `New ${type} category`}</DialogTitle></DialogHeader>
        <div className="space-y-4 py-2">
          <Field label="Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Iced Drinks" autoFocus /></Field>
          <Field label="Colour">
            <div className="flex flex-wrap gap-2">
              {COLOR_PALETTE.map((c) => (
                <button key={c} onClick={() => setForm({ ...form, color: c })}
                  className={`w-7 h-7 rounded-md border transition-all ${form.color === c ? 'ring-2 ring-primary ring-offset-2 ring-offset-card border-transparent scale-110' : 'border-border hover:scale-105'}`}
                  style={{ background: c }} aria-label={c} />
              ))}
            </div>
          </Field>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving} className="bg-primary text-primary-foreground hover:bg-primary/90">
            {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function DeleteCategoryDialog({ category, siblings, onClose, onDeleted }) {
  const [reassign, setReassign] = useState('__none__')
  const [busy, setBusy] = useState(false)
  useEffect(() => { setReassign('__none__') }, [category?.id])

  const doDelete = async () => {
    if (!category) return
    setBusy(true)
    try {
      const q = category.usage > 0 ? `?reassign_to=${encodeURIComponent(reassign)}` : ''
      const res = await fetch(`/api/categories/${category.id}${q}`, { method: 'DELETE' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Delete failed')
      toast.success('Category deleted')
      await onDeleted(); onClose()
    } catch (e) { toast.error(String(e.message || e)) } finally { setBusy(false) }
  }

  const options = (siblings || []).filter((s) => s.id !== category?.id)

  return (
    <Dialog open={!!category} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="bg-card border-border sm:max-w-[440px]">
        {category && (<>
          <DialogHeader>
            <DialogTitle>Delete "{category.name}"?</DialogTitle>
            <DialogDescription>
              {category.usage > 0
                ? `${category.usage} ${category.usage === 1 ? 'item uses' : 'items use'} this category. Choose where to move them.`
                : 'This category is not in use — safe to delete.'}
            </DialogDescription>
          </DialogHeader>
          {category.usage > 0 && (
            <div className="py-2">
              <Field label="Reassign items to">
                <Select value={reassign} onValueChange={setReassign}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Leave uncategorized</SelectItem>
                    {options.map((o) => <SelectItem key={o.id} value={o.name}>{o.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button onClick={doDelete} disabled={busy} className="bg-destructive hover:bg-destructive/90 text-destructive-foreground">
              {busy ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Trash2 className="w-4 h-4 mr-2" />} Delete
            </Button>
          </DialogFooter>
        </>)}
      </DialogContent>
    </Dialog>
  )
}

export default App
