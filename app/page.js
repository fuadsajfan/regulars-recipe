'use client'

import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  ChefHat, Package, BookOpen, LayoutDashboard, Tags, BarChart3, Settings as SettingsIcon,
  Plus, Search, Trash2, Pencil, Save, ArrowLeft, Sparkles, TrendingUp, Percent,
  AlertTriangle, IndianRupee, Loader2, X,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import { Separator } from '@/components/ui/separator'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog'

const UNITS = ['kg', 'g', 'l', 'ml', 'piece']
const CATEGORIES = ['Coffee', 'Milk', 'Tea', 'Chocolate', 'Sauces', 'Syrups', 'Bakery', 'Packaging', 'Ice Cream', 'Produce', 'Miscellaneous']
const NAV = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, soon: true },
  { key: 'ingredients', label: 'Ingredients', icon: Package },
  { key: 'recipes', label: 'Recipes', icon: BookOpen },
  { key: 'categories', label: 'Categories', icon: Tags, soon: true },
  { key: 'cost', label: 'Cost Analysis', icon: BarChart3, soon: true },
  { key: 'settings', label: 'Settings', icon: SettingsIcon, soon: true },
]

const fmt = (n, d = 2) => {
  if (n == null || Number.isNaN(Number(n))) return '—'
  return Number(n).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d })
}
const rupees = (n, d = 2) => `₹${fmt(n, d)}`

const baseUnitFor = (unit) => {
  const u = (unit || '').toLowerCase()
  if (['kg', 'g'].includes(u)) return 'g'
  if (['l', 'litre', 'ml'].includes(u)) return 'ml'
  if (['piece', 'pcs'].includes(u)) return 'piece'
  return null
}
const compatibleUnitsFor = (baseUnit) => {
  if (baseUnit === 'g') return ['g', 'kg']
  if (baseUnit === 'ml') return ['ml', 'l']
  if (baseUnit === 'piece') return ['piece']
  return UNITS
}

function statusTone(fcp) {
  if (fcp == null) return { badge: 'border-border text-muted-foreground bg-secondary/50', text: 'text-muted-foreground' }
  if (fcp <= 30) return { badge: 'border-emerald-500/40 text-emerald-400 bg-emerald-500/10', text: 'text-emerald-400' }
  if (fcp <= 40) return { badge: 'border-orange-500/40 text-orange-400 bg-orange-500/10', text: 'text-orange-400' }
  return { badge: 'border-red-500/40 text-red-400 bg-red-500/10', text: 'text-red-400' }
}

function defaultUnitFor(ing) {
  if (!ing) return 'g'
  const b = baseUnitFor(ing.purchase_unit)
  if (b === 'g') return 'g'
  if (b === 'ml') return 'ml'
  return 'piece'
}

function Field({ label, children }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-[12px] text-muted-foreground font-normal">{label}</Label>
      {children}
    </div>
  )
}

function Row({ label, value, bold, accent }) {
  return (
    <div className="flex items-center justify-between">
      <div className={`text-muted-foreground ${bold ? 'text-foreground' : ''}`}>{label}</div>
      <div className={`tabular-nums ${bold ? 'font-semibold' : ''} ${accent ? 'text-primary text-base' : ''}`}>{value}</div>
    </div>
  )
}

function MiniStat({ icon: Icon, label, value, tone }) {
  return (
    <div className="rounded-md border border-border bg-secondary/40 p-2">
      <div className="flex items-center gap-1 text-[10.5px] uppercase tracking-wider text-muted-foreground"><Icon className="w-3 h-3" /> {label}</div>
      <div className={`text-[13px] font-medium tabular-nums mt-0.5 ${tone || ''}`}>{value}</div>
    </div>
  )
}

function Stat({ label, value }) {
  return (
    <div className="rounded-lg border border-border bg-secondary/40 p-2.5">
      <div className="text-[10.5px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="text-[15px] font-medium tabular-nums mt-0.5">{value}</div>
    </div>
  )
}

function App() {
  const [view, setView] = useState('ingredients')
  const [ingredients, setIngredients] = useState([])
  const [recipes, setRecipes] = useState([])
  const [loading, setLoading] = useState(true)
  const [editingRecipeId, setEditingRecipeId] = useState(null)

  const refresh = async () => {
    try {
      const [iRes, rRes] = await Promise.all([fetch('/api/ingredients'), fetch('/api/recipes')])
      const [iData, rData] = await Promise.all([iRes.json(), rRes.json()])
      setIngredients(Array.isArray(iData) ? iData : [])
      setRecipes(Array.isArray(rData) ? rData : [])
    } catch (e) {
      toast.error('Failed to load data')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { refresh() }, [])

  const seedDemo = async () => {
    const demo = [
      { name: 'Whole Milk', category: 'Milk', supplier: 'Amul', purchase_qty: 1, purchase_unit: 'l', purchase_price: 68 },
      { name: 'Espresso Beans', category: 'Coffee', supplier: 'Blue Tokai', purchase_qty: 1, purchase_unit: 'kg', purchase_price: 1800 },
      { name: 'White Sugar', category: 'Miscellaneous', supplier: 'Local', purchase_qty: 5, purchase_unit: 'kg', purchase_price: 240 },
      { name: 'Vanilla Syrup', category: 'Syrups', supplier: 'Monin', purchase_qty: 750, purchase_unit: 'ml', purchase_price: 850 },
      { name: 'Paper Cup 240ml', category: 'Packaging', supplier: 'Chai&Co', purchase_qty: 100, purchase_unit: 'piece', purchase_price: 350 },
    ]
    for (const ing of demo) {
      await fetch('/api/ingredients', { method: 'POST', body: JSON.stringify(ing) })
    }
    toast.success('Demo ingredients loaded')
    await refresh()
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex">
      <aside className="hidden md:flex md:w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
        <div className="p-5 flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-primary/15 border border-primary/30 flex items-center justify-center">
            <ChefHat className="w-4 h-4 text-primary" />
          </div>
          <div>
            <div className="text-[15px] font-semibold tracking-tight">Regulars</div>
            <div className="text-[11px] text-muted-foreground -mt-0.5">Recipe Costing</div>
          </div>
        </div>
        <Separator className="bg-sidebar-border" />
        <nav className="flex-1 p-3 space-y-1">
          {NAV.map((item) => {
            const Icon = item.icon
            const active = view === item.key
            return (
              <button
                key={item.key}
                disabled={item.soon}
                onClick={() => !item.soon && setView(item.key)}
                className={[
                  'w-full group flex items-center gap-3 px-3 py-2 rounded-lg text-[13.5px] transition-all',
                  active ? 'bg-primary/15 text-primary border border-primary/25' : 'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
                  item.soon ? 'opacity-40 cursor-not-allowed' : '',
                ].join(' ')}
              >
                <Icon className="w-4 h-4" />
                <span className="flex-1 text-left">{item.label}</span>
                {item.soon && <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Soon</span>}
              </button>
            )
          })}
        </nav>
        <div className="p-3">
          <div className="rounded-lg border border-sidebar-border p-3 bg-sidebar-accent/40">
            <div className="text-[11px] text-muted-foreground">Live costing</div>
            <div className="text-[12.5px] mt-0.5">Update any ingredient — every recipe updates instantly.</div>
          </div>
        </div>
      </aside>

      <main className="flex-1 min-w-0">
        <div className="sticky top-0 z-20 backdrop-blur-md bg-background/70 border-b border-border">
          <div className="px-6 h-14 flex items-center gap-3">
            <div className="md:hidden flex items-center gap-2">
              <ChefHat className="w-4 h-4 text-primary" />
              <span className="font-semibold">Regulars</span>
            </div>
            <div className="flex-1" />
            {ingredients.length === 0 && !loading && (
              <Button variant="outline" size="sm" onClick={seedDemo} className="border-primary/30 text-primary hover:bg-primary/10 hover:text-primary">
                <Sparkles className="w-3.5 h-3.5 mr-1.5" /> Load demo data
              </Button>
            )}
          </div>
        </div>

        <div className="p-6 md:p-8 max-w-[1400px] mx-auto">
          {loading ? (
            <div className="h-[60vh] flex items-center justify-center text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin mr-2" /> Loading workspace…
            </div>
          ) : editingRecipeId !== null ? (
            <RecipeBuilder
              recipeId={editingRecipeId}
              recipes={recipes}
              ingredients={ingredients}
              onClose={() => setEditingRecipeId(null)}
              onSaved={async () => { await refresh() }}
            />
          ) : view === 'ingredients' ? (
            <IngredientsView ingredients={ingredients} onChange={refresh} />
          ) : view === 'recipes' ? (
            <RecipesView recipes={recipes} ingredients={ingredients} onOpen={(id) => setEditingRecipeId(id)} onNew={() => setEditingRecipeId('new')} onChange={refresh} />
          ) : null}
        </div>
      </main>
    </div>
  )
}

function IngredientsView({ ingredients, onChange }) {
  const [query, setQuery] = useState('')
  const [openDialog, setOpenDialog] = useState(false)
  const [editing, setEditing] = useState(null)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return ingredients
    return ingredients.filter((i) => [i.name, i.category, i.supplier].filter(Boolean).some((s) => s.toLowerCase().includes(q)))
  }, [ingredients, query])

  const remove = async (id) => {
    await fetch(`/api/ingredients/${id}`, { method: 'DELETE' })
    toast.success('Ingredient deleted')
    onChange()
  }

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
                <th className="text-right font-medium px-5 py-3">Updated</th>
                <th className="px-5 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-5 py-16 text-center text-muted-foreground">
                    <Package className="w-8 h-8 mx-auto mb-3 opacity-40" />
                    No ingredients yet. Click <span className="text-primary">New Ingredient</span> or <span className="text-primary">Load demo data</span> to get started.
                  </td>
                </tr>
              ) : filtered.map((ing) => (
                <tr key={ing.id} className="border-t border-border hover:bg-secondary/30 transition-colors">
                  <td className="px-5 py-3.5 font-medium">{ing.name}</td>
                  <td className="px-5 py-3.5"><Badge variant="secondary" className="bg-secondary text-muted-foreground border-0 font-normal">{ing.category || '—'}</Badge></td>
                  <td className="px-5 py-3.5 text-muted-foreground">{ing.supplier || '—'}</td>
                  <td className="px-5 py-3.5 text-right tabular-nums">{rupees(ing.purchase_price)} <span className="text-muted-foreground text-xs">/ {fmt(ing.purchase_qty, 0)} {ing.purchase_unit}</span></td>
                  <td className="px-5 py-3.5 text-right tabular-nums text-primary">{ing.cost_per_gram != null ? rupees(ing.cost_per_gram, 4) : '—'}</td>
                  <td className="px-5 py-3.5 text-right tabular-nums text-primary">{ing.cost_per_ml != null ? rupees(ing.cost_per_ml, 4) : '—'}</td>
                  <td className="px-5 py-3.5 text-right tabular-nums text-primary">{ing.cost_per_piece != null ? rupees(ing.cost_per_piece, 4) : '—'}</td>
                  <td className="px-5 py-3.5 text-right text-muted-foreground text-xs">{new Date(ing.updated_at).toLocaleDateString('en-IN')}</td>
                  <td className="px-5 py-3.5 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => { setEditing(ing); setOpenDialog(true) }}>
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button size="icon" variant="ghost" className="h-8 w-8 hover:text-destructive"><Trash2 className="w-3.5 h-3.5" /></Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent className="bg-card border-border">
                          <AlertDialogHeader>
                            <AlertDialogTitle>Delete “{ing.name}”?</AlertDialogTitle>
                            <AlertDialogDescription>Recipes using this ingredient will show an error until re-linked.</AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction onClick={() => remove(ing.id)} className="bg-destructive hover:bg-destructive/90">Delete</AlertDialogAction>
                          </AlertDialogFooter>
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

      <IngredientDialog open={openDialog} onOpenChange={setOpenDialog} editing={editing} onSaved={async () => { setOpenDialog(false); await onChange() }} />
    </div>
  )
}

function IngredientDialog({ open, onOpenChange, editing, onSaved }) {
  const [form, setForm] = useState({ name: '', category: '', supplier: '', purchase_qty: '', purchase_unit: 'kg', purchase_price: '' })
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) {
      if (editing) {
        setForm({
          name: editing.name || '', category: editing.category || '', supplier: editing.supplier || '',
          purchase_qty: editing.purchase_qty ?? '', purchase_unit: editing.purchase_unit || 'kg', purchase_price: editing.purchase_price ?? '',
        })
      } else {
        setForm({ name: '', category: '', supplier: '', purchase_qty: '', purchase_unit: 'kg', purchase_price: '' })
      }
    }
  }, [open, editing])

  const derivedPreview = useMemo(() => {
    const qty = Number(form.purchase_qty)
    const price = Number(form.purchase_price)
    const u = form.purchase_unit
    if (!qty || !price || !u) return null
    const factor = { kg: 1000, g: 1, l: 1000, ml: 1, piece: 1 }[u]
    const base = { kg: 'g', g: 'g', l: 'ml', ml: 'ml', piece: 'piece' }[u]
    if (!factor) return null
    return { cpb: price / (qty * factor), base }
  }, [form])

  const save = async () => {
    if (!form.name || !form.purchase_qty || !form.purchase_price) {
      toast.error('Fill name, quantity and price'); return
    }
    setSaving(true)
    try {
      const url = editing ? `/api/ingredients/${editing.id}` : '/api/ingredients'
      const method = editing ? 'PUT' : 'POST'
      const res = await fetch(url, { method, body: JSON.stringify(form) })
      if (!res.ok) throw new Error('Save failed')
      toast.success(editing ? 'Ingredient updated — all recipes re-costed' : 'Ingredient added')
      onSaved()
    } catch (e) {
      toast.error(String(e.message || e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card border-border sm:max-w-[520px]">
        <DialogHeader><DialogTitle>{editing ? 'Edit ingredient' : 'New ingredient'}</DialogTitle></DialogHeader>
        <div className="space-y-4 py-2">
          <Field label="Ingredient name">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Whole Milk" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Category">
              <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field label="Supplier">
              <Input value={form.supplier} onChange={(e) => setForm({ ...form, supplier: e.target.value })} placeholder="e.g. Amul" />
            </Field>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Purchase qty">
              <Input type="number" step="any" value={form.purchase_qty} onChange={(e) => setForm({ ...form, purchase_qty: e.target.value })} />
            </Field>
            <Field label="Unit">
              <Select value={form.purchase_unit} onValueChange={(v) => setForm({ ...form, purchase_unit: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{UNITS.map((u) => <SelectItem key={u} value={u}>{u}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field label="Price (₹)">
              <Input type="number" step="any" value={form.purchase_price} onChange={(e) => setForm({ ...form, purchase_price: e.target.value })} />
            </Field>
          </div>

          {derivedPreview && (
            <div className="rounded-lg border border-primary/25 bg-primary/5 p-3 flex items-center gap-3">
              <Sparkles className="w-4 h-4 text-primary" />
              <div className="text-sm">
                <span className="text-muted-foreground">Auto-calculated:</span>{' '}
                <span className="text-primary font-medium">{rupees(derivedPreview.cpb, 4)}</span>{' '}
                <span className="text-muted-foreground">per {derivedPreview.base}</span>
              </div>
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

function RecipesView({ recipes, ingredients, onOpen, onNew, onChange }) {
  const [query, setQuery] = useState('')
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return recipes
    return recipes.filter((r) => (r.name || '').toLowerCase().includes(q))
  }, [recipes, query])

  const remove = async (id) => {
    await fetch(`/api/recipes/${id}`, { method: 'DELETE' })
    toast.success('Recipe deleted')
    onChange()
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Recipes</h1>
          <p className="text-muted-foreground text-sm mt-1">Build recipes — costs update automatically when ingredient prices change.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search recipes…" className="pl-8 w-64 bg-card" />
          </div>
          <Button onClick={onNew} disabled={ingredients.length === 0} className="bg-primary text-primary-foreground hover:bg-primary/90">
            <Plus className="w-4 h-4 mr-1.5" /> New Recipe
          </Button>
        </div>
      </div>

      {ingredients.length === 0 ? (
        <Card className="bg-card border-border card-elevated"><CardContent className="py-16 text-center text-muted-foreground">Add some ingredients first, then come back to build recipes.</CardContent></Card>
      ) : filtered.length === 0 ? (
        <Card className="bg-card border-border card-elevated"><CardContent className="py-16 text-center text-muted-foreground"><BookOpen className="w-8 h-8 mx-auto mb-3 opacity-40" />No recipes yet — click <span className="text-primary">New Recipe</span>.</CardContent></Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((r) => {
            const c = r.computed || {}
            const fcp = c.food_cost_pct
            const tone = statusTone(fcp)
            return (
              <Card key={r.id} className="bg-card border-border card-elevated hover:border-primary/40 transition-all cursor-pointer group" onClick={() => onOpen(r.id)}>
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-[15.5px] font-semibold group-hover:text-primary transition-colors">{r.name}</CardTitle>
                      <div className="text-xs text-muted-foreground mt-1">{r.yield_qty} × {r.yield_label}</div>
                    </div>
                    <Badge variant="outline" className={`border ${tone.badge}`}>{fcp != null ? `${fmt(fcp, 1)}%` : 'No price'}</Badge>
                  </div>
                </CardHeader>
                <CardContent className="pt-0 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <Stat label="Cost / serving" value={rupees(c.cost_per_serving || 0)} />
                    <Stat label="Selling" value={c.selling_price ? rupees(c.selling_price) : '—'} />
                    <Stat label="Gross profit" value={c.gross_profit != null ? rupees(c.gross_profit) : '—'} />
                    <Stat label="Margin" value={c.gross_margin_pct != null ? `${fmt(c.gross_margin_pct, 1)}%` : '—'} />
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <div className="text-[11px] text-muted-foreground">Updated {new Date(r.updated_at).toLocaleDateString('en-IN')}</div>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button size="icon" variant="ghost" className="h-7 w-7 hover:text-destructive" onClick={(e) => e.stopPropagation()}><Trash2 className="w-3.5 h-3.5" /></Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent className="bg-card border-border" onClick={(e) => e.stopPropagation()}>
                        <AlertDialogHeader><AlertDialogTitle>Delete “{r.name}”?</AlertDialogTitle></AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction onClick={() => remove(r.id)} className="bg-destructive hover:bg-destructive/90">Delete</AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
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

function RecipeBuilder({ recipeId, recipes, ingredients, onClose, onSaved }) {
  const existing = recipeId !== 'new' ? recipes.find((r) => r.id === recipeId) : null

  const [form, setForm] = useState(() => existing ? {
    id: existing.id, name: existing.name || '', category: existing.category || '',
    yield_qty: existing.yield_qty || 1, yield_label: existing.yield_label || 'serving', notes: existing.notes || '',
    ingredients: existing.ingredients || [], packaging_cost: existing.packaging_cost || 0,
    labour_cost: existing.labour_cost || 0, wastage_pct: existing.wastage_pct || 0,
    selling_price: existing.selling_price ?? '', target_food_cost_pct: existing.target_food_cost_pct ?? 30,
  } : {
    id: null, name: '', category: '', yield_qty: 1, yield_label: 'serving', notes: '',
    ingredients: [], packaging_cost: 0, labour_cost: 0, wastage_pct: 0,
    selling_price: '', target_food_cost_pct: 30,
  })

  const [priceMode, setPriceMode] = useState('selling')
  const [saving, setSaving] = useState(false)

  const ingredientMap = useMemo(() => Object.fromEntries(ingredients.map((i) => [i.id, i])), [ingredients])

  const computed = useMemo(() => {
    const lines = (form.ingredients || []).map((li) => {
      const ing = ingredientMap[li.ingredient_id]
      if (!ing) return { ...li, ingredient_name: '—', line_cost: 0, error: 'Choose ingredient' }
      const factor = { kg: 1000, g: 1, l: 1000, ml: 1, piece: 1 }[ing.purchase_unit] || 1
      const ingBase = { kg: 'g', g: 'g', l: 'ml', ml: 'ml', piece: 'piece' }[ing.purchase_unit]
      const cpb = Number(ing.purchase_price) / (Number(ing.purchase_qty) * factor)
      const rFactor = { kg: 1000, g: 1, l: 1000, ml: 1, piece: 1 }[li.unit]
      const rBase = { kg: 'g', g: 'g', l: 'ml', ml: 'ml', piece: 'piece' }[li.unit]
      if (rBase !== ingBase) return { ...li, ingredient_name: ing.name, line_cost: 0, error: `Recipe uses ${rBase || '?'}, ingredient is in ${ingBase}` }
      const baseQty = Number(li.qty || 0) * rFactor
      return { ...li, ingredient_name: ing.name, line_cost: baseQty * cpb }
    })
    const ingredients_cost = lines.reduce((s, l) => s + (l.line_cost || 0), 0)
    const subtotal = ingredients_cost + Number(form.packaging_cost || 0) + Number(form.labour_cost || 0)
    const wastage_amt = subtotal * (Number(form.wastage_pct || 0) / 100)
    const total_cost = subtotal + wastage_amt
    const yield_qty = Math.max(Number(form.yield_qty || 1), 1)
    const cost_per_serving = total_cost / yield_qty
    const sp = form.selling_price !== '' ? Number(form.selling_price) : null
    const tgt = form.target_food_cost_pct !== '' ? Number(form.target_food_cost_pct) : null
    let food_cost_pct = null, gross_profit = null, gross_margin_pct = null, suggested_selling_price = null
    if (sp && sp > 0) {
      food_cost_pct = (cost_per_serving / sp) * 100
      gross_profit = sp - cost_per_serving
      gross_margin_pct = (gross_profit / sp) * 100
    }
    if (tgt && tgt > 0) suggested_selling_price = cost_per_serving / (tgt / 100)
    return { lines, ingredients_cost, subtotal, wastage_amt, total_cost, cost_per_serving, food_cost_pct, gross_profit, gross_margin_pct, suggested_selling_price }
  }, [form, ingredientMap])

  const addLine = () => setForm((f) => ({ ...f, ingredients: [...f.ingredients, { ingredient_id: ingredients[0]?.id || '', qty: 0, unit: defaultUnitFor(ingredients[0]) }] }))
  const removeLine = (idx) => setForm((f) => ({ ...f, ingredients: f.ingredients.filter((_, i) => i !== idx) }))
  const updateLine = (idx, patch) => setForm((f) => ({ ...f, ingredients: f.ingredients.map((li, i) => i === idx ? { ...li, ...patch } : li) }))

  const save = async () => {
    if (!form.name) { toast.error('Recipe needs a name'); return }
    if (form.ingredients.length === 0) { toast.error('Add at least one ingredient'); return }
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
    } catch (e) {
      toast.error(String(e.message || e))
    } finally {
      setSaving(false)
    }
  }

  const useSuggested = () => {
    if (computed.suggested_selling_price) {
      setForm((f) => ({ ...f, selling_price: Number(computed.suggested_selling_price.toFixed(2)) }))
      setPriceMode('selling')
      toast.success('Applied suggested selling price')
    }
  }

  const tone = statusTone(computed.food_cost_pct)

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
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving} className="bg-primary text-primary-foreground hover:bg-primary/90">
            {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />} Save recipe
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-5">
          <Card className="bg-card border-border card-elevated">
            <CardHeader className="pb-3"><CardTitle className="text-[15px]">Details</CardTitle></CardHeader>
            <CardContent className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Field label="Category">
                <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                  <SelectTrigger><SelectValue placeholder="Category" /></SelectTrigger>
                  <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field label="Yield qty"><Input type="number" step="any" value={form.yield_qty} onChange={(e) => setForm({ ...form, yield_qty: e.target.value })} /></Field>
              <Field label="Yield unit"><Input value={form.yield_label} onChange={(e) => setForm({ ...form, yield_label: e.target.value })} placeholder="serving" /></Field>
              <Field label="Wastage %"><Input type="number" step="any" value={form.wastage_pct} onChange={(e) => setForm({ ...form, wastage_pct: e.target.value })} /></Field>
              <div className="md:col-span-4">
                <Field label="Notes"><Textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Preparation notes…" /></Field>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-card border-border card-elevated">
            <CardHeader className="pb-3 flex flex-row items-center justify-between">
              <CardTitle className="text-[15px]">Ingredients</CardTitle>
              <Button size="sm" variant="outline" onClick={addLine}><Plus className="w-3.5 h-3.5 mr-1.5" /> Add ingredient</Button>
            </CardHeader>
            <CardContent className="space-y-2">
              {form.ingredients.length === 0 && (
                <div className="text-sm text-muted-foreground py-6 text-center border border-dashed border-border rounded-lg">
                  No ingredients yet — click <span className="text-primary">Add ingredient</span>.
                </div>
              )}
              {form.ingredients.map((li, idx) => {
                const ing = ingredientMap[li.ingredient_id]
                const compatUnits = ing ? compatibleUnitsFor(baseUnitFor(ing.purchase_unit)) : UNITS
                const line = computed.lines[idx] || {}
                return (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-start">
                    <div className="col-span-6">
                      <Select value={li.ingredient_id} onValueChange={(v) => { const newIng = ingredientMap[v]; updateLine(idx, { ingredient_id: v, unit: defaultUnitFor(newIng) }) }}>
                        <SelectTrigger><SelectValue placeholder="Select ingredient" /></SelectTrigger>
                        <SelectContent>
                          {ingredients.map((i) => (
                            <SelectItem key={i.id} value={i.id}>{i.name} <span className="text-muted-foreground text-xs ml-1">({i.purchase_unit})</span></SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-2"><Input type="number" step="any" placeholder="Qty" value={li.qty} onChange={(e) => updateLine(idx, { qty: e.target.value })} /></div>
                    <div className="col-span-2">
                      <Select value={li.unit} onValueChange={(v) => updateLine(idx, { unit: v })}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>{compatUnits.map((u) => <SelectItem key={u} value={u}>{u}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-2 flex items-center gap-1">
                      <div className="flex-1 text-right tabular-nums text-sm px-2 py-2">
                        {line.error ? (
                          <span className="text-red-400 text-xs inline-flex items-center gap-1"><AlertTriangle className="w-3 h-3" /> {line.error}</span>
                        ) : (
                          <span className="text-primary font-medium">{rupees(line.line_cost || 0)}</span>
                        )}
                      </div>
                      <Button size="icon" variant="ghost" className="h-8 w-8 hover:text-destructive" onClick={() => removeLine(idx)}><X className="w-3.5 h-3.5" /></Button>
                    </div>
                  </div>
                )
              })}
            </CardContent>
          </Card>

          <Card className="bg-card border-border card-elevated">
            <CardHeader className="pb-3"><CardTitle className="text-[15px]">Additional costs</CardTitle></CardHeader>
            <CardContent className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <Field label="Packaging (₹)"><Input type="number" step="any" value={form.packaging_cost} onChange={(e) => setForm({ ...form, packaging_cost: e.target.value })} /></Field>
              <Field label="Labour (₹)"><Input type="number" step="any" value={form.labour_cost} onChange={(e) => setForm({ ...form, labour_cost: e.target.value })} /></Field>
              <Field label="Wastage %"><Input type="number" step="any" value={form.wastage_pct} onChange={(e) => setForm({ ...form, wastage_pct: e.target.value })} /></Field>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-5">
          <Card className="bg-card border-border card-elevated sticky top-20">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-[15px]">Cost summary</CardTitle>
                <Badge variant="outline" className={`border ${tone.badge}`}>
                  {computed.food_cost_pct != null ? `${fmt(computed.food_cost_pct, 1)}% food cost` : 'set a price'}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5 text-sm">
                <Row label="Ingredients" value={rupees(computed.ingredients_cost)} />
                <Row label="Packaging" value={rupees(form.packaging_cost || 0)} />
                <Row label="Labour" value={rupees(form.labour_cost || 0)} />
                <Row label={`Wastage (${fmt(form.wastage_pct || 0, 0)}%)`} value={rupees(computed.wastage_amt)} />
                <Separator className="my-2" />
                <Row label="Total recipe cost" value={rupees(computed.total_cost)} bold />
                <Row label={`Cost per ${form.yield_label || 'serving'}`} value={rupees(computed.cost_per_serving)} bold accent />
              </div>

              <Separator />

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-[12.5px] font-medium">Pricing calculator</div>
                  <div className="inline-flex rounded-md border border-border p-0.5 bg-secondary/30">
                    <button onClick={() => setPriceMode('selling')} className={`px-2.5 py-1 text-[11.5px] rounded ${priceMode === 'selling' ? 'bg-primary/15 text-primary' : 'text-muted-foreground'}`}>Set price</button>
                    <button onClick={() => setPriceMode('target')} className={`px-2.5 py-1 text-[11.5px] rounded ${priceMode === 'target' ? 'bg-primary/15 text-primary' : 'text-muted-foreground'}`}>Set food cost %</button>
                  </div>
                </div>

                {priceMode === 'selling' ? (
                  <Field label="Selling price (₹)">
                    <Input type="number" step="any" value={form.selling_price} onChange={(e) => setForm({ ...form, selling_price: e.target.value })} placeholder="e.g. 180" />
                  </Field>
                ) : (
                  <>
                    <Field label="Target food cost %">
                      <Input type="number" step="any" value={form.target_food_cost_pct} onChange={(e) => setForm({ ...form, target_food_cost_pct: e.target.value })} />
                    </Field>
                    <div className="rounded-lg border border-primary/25 bg-primary/5 p-3 flex items-center justify-between">
                      <div>
                        <div className="text-[11px] text-muted-foreground">Suggested selling price</div>
                        <div className="text-lg font-semibold text-primary tabular-nums">{computed.suggested_selling_price ? rupees(computed.suggested_selling_price) : '—'}</div>
                      </div>
                      <Button size="sm" onClick={useSuggested} className="bg-primary text-primary-foreground hover:bg-primary/90">Use</Button>
                    </div>
                  </>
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
                    computed.food_cost_pct <= 30 ? 'Healthy margin — good pricing.' :
                    computed.food_cost_pct <= 40 ? 'Average margin — consider a small price bump or cost cut.' :
                    'Poor margin — recipe is losing money, revise pricing or reduce costs.'}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

export default App
