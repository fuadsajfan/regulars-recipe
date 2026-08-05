#!/usr/bin/env python3
"""
Density-based Unit Conversion Testing for Regulars Recipe Costing
Tests the new density feature added in June 2025 update.
"""

import requests
import json
import os
from dotenv import load_dotenv

load_dotenv()

BASE_URL = os.getenv('NEXT_PUBLIC_BASE_URL', 'https://recipe-costing-25.preview.emergentagent.com')
API_BASE = f"{BASE_URL}/api"

# Store created IDs for cleanup
created_ids = {
    'ingredients': [],
    'packaging': [],
    'recipes': []
}

def log_test(test_name, passed, details=""):
    status = "✅ PASS" if passed else "❌ FAIL"
    print(f"\n{status}: {test_name}")
    if details:
        print(f"  Details: {details}")
    return passed

def cleanup():
    """Clean up all created test data"""
    print("\n" + "="*80)
    print("CLEANUP: Removing all test data...")
    print("="*80)
    
    # Delete recipes first (they reference ingredients)
    for recipe_id in created_ids['recipes']:
        try:
            resp = requests.delete(f"{API_BASE}/recipes/{recipe_id}")
            if resp.status_code == 200:
                print(f"  Deleted recipe: {recipe_id}")
        except Exception as e:
            print(f"  Failed to delete recipe {recipe_id}: {e}")
    
    # Delete ingredients
    for ing_id in created_ids['ingredients']:
        try:
            resp = requests.delete(f"{API_BASE}/ingredients/{ing_id}")
            if resp.status_code == 200:
                print(f"  Deleted ingredient: {ing_id}")
        except Exception as e:
            print(f"  Failed to delete ingredient {ing_id}: {e}")
    
    # Delete packaging
    for pkg_id in created_ids['packaging']:
        try:
            resp = requests.delete(f"{API_BASE}/packaging/{pkg_id}")
            if resp.status_code == 200:
                print(f"  Deleted packaging: {pkg_id}")
        except Exception as e:
            print(f"  Failed to delete packaging {pkg_id}: {e}")
    
    print("Cleanup complete.\n")

def test_scenario_1_volume_purchased_with_density():
    """
    Scenario 1: Density-aware ingredient derived cost — VOLUME purchased
    POST /api/ingredients { name: "Chocolate Sauce", category: "Sauces", 
         purchase_qty: 1, purchase_unit: "l", purchase_price: 420, density: 1.25 }
    Expected: cost_per_ml ≈ 0.42, cost_per_gram ≈ 0.336 (0.42 / 1.25), base_unit = "ml"
    """
    print("\n" + "="*80)
    print("SCENARIO 1: Volume Purchased with Density (Chocolate Sauce)")
    print("="*80)
    
    all_passed = True
    
    try:
        payload = {
            "name": "Chocolate Sauce",
            "category": "Sauces",
            "purchase_qty": 1,
            "purchase_unit": "l",
            "purchase_price": 420,
            "density": 1.25
        }
        resp = requests.post(f"{API_BASE}/ingredients", json=payload)
        data = resp.json()
        
        if resp.status_code == 200 and 'id' in data:
            choc_id = data['id']
            created_ids['ingredients'].append(choc_id)
            
            # Expected values
            expected_cost_per_ml = 420 / 1000  # 0.42
            expected_cost_per_gram = expected_cost_per_ml / 1.25  # 0.336
            expected_base_unit = "ml"
            
            actual_cost_per_ml = data.get('cost_per_ml')
            actual_cost_per_gram = data.get('cost_per_gram')
            actual_base_unit = data.get('base_unit')
            
            passed = (
                abs(actual_cost_per_ml - expected_cost_per_ml) < 0.001 and
                abs(actual_cost_per_gram - expected_cost_per_gram) < 0.001 and
                actual_base_unit == expected_base_unit and
                data.get('cost_per_piece') is None
            )
            
            all_passed &= log_test(
                "Chocolate Sauce: Volume purchased with density",
                passed,
                f"cost_per_ml: {actual_cost_per_ml:.4f} (expected {expected_cost_per_ml:.4f}), "
                f"cost_per_gram: {actual_cost_per_gram:.4f} (expected {expected_cost_per_gram:.4f}), "
                f"base_unit: {actual_base_unit} (expected {expected_base_unit}), ID: {choc_id}"
            )
        else:
            all_passed &= log_test("Chocolate Sauce creation", False, f"Status: {resp.status_code}, Response: {data}")
    except Exception as e:
        all_passed &= log_test("Chocolate Sauce creation", False, f"Exception: {e}")
    
    return all_passed

def test_scenario_2_weight_purchased_with_density():
    """
    Scenario 2: Density-aware ingredient derived cost — WEIGHT purchased
    POST /api/ingredients { name: "Honey", category: "Miscellaneous", 
         purchase_qty: 1, purchase_unit: "kg", purchase_price: 500, density: 1.42 }
    Expected: cost_per_gram ≈ 0.5 (500 / 1000), cost_per_ml ≈ 0.71 (0.5 * 1.42), base_unit = "g"
    """
    print("\n" + "="*80)
    print("SCENARIO 2: Weight Purchased with Density (Honey)")
    print("="*80)
    
    all_passed = True
    
    try:
        payload = {
            "name": "Honey",
            "category": "Miscellaneous",
            "purchase_qty": 1,
            "purchase_unit": "kg",
            "purchase_price": 500,
            "density": 1.42
        }
        resp = requests.post(f"{API_BASE}/ingredients", json=payload)
        data = resp.json()
        
        if resp.status_code == 200 and 'id' in data:
            honey_id = data['id']
            created_ids['ingredients'].append(honey_id)
            
            # Expected values
            expected_cost_per_gram = 500 / 1000  # 0.5
            expected_cost_per_ml = expected_cost_per_gram * 1.42  # 0.71
            expected_base_unit = "g"
            
            actual_cost_per_gram = data.get('cost_per_gram')
            actual_cost_per_ml = data.get('cost_per_ml')
            actual_base_unit = data.get('base_unit')
            
            passed = (
                abs(actual_cost_per_gram - expected_cost_per_gram) < 0.001 and
                abs(actual_cost_per_ml - expected_cost_per_ml) < 0.001 and
                actual_base_unit == expected_base_unit and
                data.get('cost_per_piece') is None
            )
            
            all_passed &= log_test(
                "Honey: Weight purchased with density",
                passed,
                f"cost_per_gram: {actual_cost_per_gram:.4f} (expected {expected_cost_per_gram:.4f}), "
                f"cost_per_ml: {actual_cost_per_ml:.4f} (expected {expected_cost_per_ml:.4f}), "
                f"base_unit: {actual_base_unit} (expected {expected_base_unit}), ID: {honey_id}"
            )
        else:
            all_passed &= log_test("Honey creation", False, f"Status: {resp.status_code}, Response: {data}")
    except Exception as e:
        all_passed &= log_test("Honey creation", False, f"Exception: {e}")
    
    return all_passed

def test_scenario_3_no_density():
    """
    Scenario 3: Ingredient WITHOUT density
    POST /api/ingredients { name: "Sugar", purchase_qty: 5, purchase_unit: "kg", purchase_price: 240 }
    Expected: cost_per_gram ≈ 0.048, cost_per_ml MUST be null (no density → no cross-derivation)
    """
    print("\n" + "="*80)
    print("SCENARIO 3: Ingredient WITHOUT Density (Sugar)")
    print("="*80)
    
    all_passed = True
    
    try:
        payload = {
            "name": "Sugar",
            "category": "Sweeteners",
            "purchase_qty": 5,
            "purchase_unit": "kg",
            "purchase_price": 240
        }
        resp = requests.post(f"{API_BASE}/ingredients", json=payload)
        data = resp.json()
        
        if resp.status_code == 200 and 'id' in data:
            sugar_id = data['id']
            created_ids['ingredients'].append(sugar_id)
            
            # Expected values
            expected_cost_per_gram = 240 / 5000  # 0.048
            
            actual_cost_per_gram = data.get('cost_per_gram')
            actual_cost_per_ml = data.get('cost_per_ml')
            
            passed = (
                abs(actual_cost_per_gram - expected_cost_per_gram) < 0.001 and
                actual_cost_per_ml is None
            )
            
            all_passed &= log_test(
                "Sugar: No density, cost_per_ml must be null",
                passed,
                f"cost_per_gram: {actual_cost_per_gram:.4f} (expected {expected_cost_per_gram:.4f}), "
                f"cost_per_ml: {actual_cost_per_ml} (expected None), ID: {sugar_id}"
            )
        else:
            all_passed &= log_test("Sugar creation", False, f"Status: {resp.status_code}, Response: {data}")
    except Exception as e:
        all_passed &= log_test("Sugar creation", False, f"Exception: {e}")
    
    return all_passed

def test_scenario_4_recipe_cross_conversion_with_density():
    """
    Scenario 4: Recipe line cross-conversion USING density
    Using Chocolate Sauce (cost_per_ml=0.42, cost_per_gram=0.336, density=1.25):
    a) 30g → line_cost = 10.08 (30 × 0.336)
    b) 24ml → line_cost = 10.08 (24 × 0.42) - equivalent weight, round-trip consistent
    c) Custom units: 1 tsp (5ml) = ₹2.10, 1 tbsp (15ml) = ₹6.30, 1 shot (30ml) = ₹12.60, 1 scoop (30ml) = ₹12.60
    """
    print("\n" + "="*80)
    print("SCENARIO 4: Recipe Cross-Conversion with Density")
    print("="*80)
    
    all_passed = True
    
    # Get Chocolate Sauce ID
    choc_id = created_ids['ingredients'][0] if created_ids['ingredients'] else None
    if not choc_id:
        return log_test("Recipe cross-conversion", False, "Chocolate Sauce not found")
    
    # Test 4a: Recipe using 30g of Chocolate Sauce
    try:
        payload = {
            "name": "Recipe with 30g Chocolate",
            "category": "Test",
            "yield_qty": 1,
            "yield_unit": "piece",
            "ingredients": [
                {"ingredient_id": choc_id, "qty": 30, "unit": "g"}
            ],
            "packaging_items": [],
            "sub_recipes": []
        }
        resp = requests.post(f"{API_BASE}/recipes", json=payload)
        data = resp.json()
        
        if resp.status_code == 200 and 'id' in data:
            recipe_id = data['id']
            created_ids['recipes'].append(recipe_id)
            
            computed = data.get('computed', {})
            lines = computed.get('lines', [])
            
            if lines:
                line = lines[0]
                expected_line_cost = 30 * 0.336  # 10.08
                actual_line_cost = line.get('line_cost', 0)
                
                passed = abs(actual_line_cost - expected_line_cost) < 0.01
                all_passed &= log_test(
                    "Recipe with 30g Chocolate Sauce",
                    passed,
                    f"line_cost: {actual_line_cost:.2f} (expected {expected_line_cost:.2f})"
                )
            else:
                all_passed &= log_test("Recipe with 30g Chocolate", False, "No ingredient lines found")
        else:
            all_passed &= log_test("Recipe with 30g Chocolate", False, f"Status: {resp.status_code}")
    except Exception as e:
        all_passed &= log_test("Recipe with 30g Chocolate", False, f"Exception: {e}")
    
    # Test 4b: Recipe using 24ml of Chocolate Sauce (equivalent weight)
    try:
        payload = {
            "name": "Recipe with 24ml Chocolate",
            "category": "Test",
            "yield_qty": 1,
            "yield_unit": "piece",
            "ingredients": [
                {"ingredient_id": choc_id, "qty": 24, "unit": "ml"}
            ],
            "packaging_items": [],
            "sub_recipes": []
        }
        resp = requests.post(f"{API_BASE}/recipes", json=payload)
        data = resp.json()
        
        if resp.status_code == 200 and 'id' in data:
            recipe_id = data['id']
            created_ids['recipes'].append(recipe_id)
            
            computed = data.get('computed', {})
            lines = computed.get('lines', [])
            
            if lines:
                line = lines[0]
                expected_line_cost = 24 * 0.42  # 10.08
                actual_line_cost = line.get('line_cost', 0)
                
                passed = abs(actual_line_cost - expected_line_cost) < 0.01
                all_passed &= log_test(
                    "Recipe with 24ml Chocolate Sauce (round-trip consistent)",
                    passed,
                    f"line_cost: {actual_line_cost:.2f} (expected {expected_line_cost:.2f})"
                )
            else:
                all_passed &= log_test("Recipe with 24ml Chocolate", False, "No ingredient lines found")
        else:
            all_passed &= log_test("Recipe with 24ml Chocolate", False, f"Status: {resp.status_code}")
    except Exception as e:
        all_passed &= log_test("Recipe with 24ml Chocolate", False, f"Exception: {e}")
    
    # Test 4c: Custom units - tsp, tbsp, shot, scoop
    custom_units = [
        ("tsp", 5, 2.10),   # 5ml × 0.42 = 2.10
        ("tbsp", 15, 6.30),  # 15ml × 0.42 = 6.30
        ("shot", 30, 12.60), # 30ml × 0.42 = 12.60
        ("scoop", 30, 12.60) # 30ml × 0.42 = 12.60
    ]
    
    for unit_name, qty_ml, expected_cost in custom_units:
        try:
            payload = {
                "name": f"Recipe with 1 {unit_name} Chocolate",
                "category": "Test",
                "yield_qty": 1,
                "yield_unit": "piece",
                "ingredients": [
                    {"ingredient_id": choc_id, "qty": 1, "unit": unit_name}
                ],
                "packaging_items": [],
                "sub_recipes": []
            }
            resp = requests.post(f"{API_BASE}/recipes", json=payload)
            data = resp.json()
            
            if resp.status_code == 200 and 'id' in data:
                recipe_id = data['id']
                created_ids['recipes'].append(recipe_id)
                
                computed = data.get('computed', {})
                lines = computed.get('lines', [])
                
                if lines:
                    line = lines[0]
                    actual_line_cost = line.get('line_cost', 0)
                    
                    passed = abs(actual_line_cost - expected_cost) < 0.01
                    all_passed &= log_test(
                        f"Recipe with 1 {unit_name} Chocolate Sauce",
                        passed,
                        f"line_cost: {actual_line_cost:.2f} (expected {expected_cost:.2f})"
                    )
                else:
                    all_passed &= log_test(f"Recipe with 1 {unit_name} Chocolate", False, "No ingredient lines found")
            else:
                all_passed &= log_test(f"Recipe with 1 {unit_name} Chocolate", False, f"Status: {resp.status_code}")
        except Exception as e:
            all_passed &= log_test(f"Recipe with 1 {unit_name} Chocolate", False, f"Exception: {e}")
    
    return all_passed

def test_scenario_5_recipe_cross_conversion_failure():
    """
    Scenario 5: Recipe line cross-conversion FAILURE without density
    Sugar (no density) used in a recipe with unit "ml" 100 → 
    computed.lines[0].error should contain "Density required" and line_cost = 0.
    The rest of the recipe's totals should still compute (not crash, not 500).
    """
    print("\n" + "="*80)
    print("SCENARIO 5: Recipe Cross-Conversion Failure (No Density)")
    print("="*80)
    
    all_passed = True
    
    # Get Sugar ID (no density)
    sugar_id = created_ids['ingredients'][2] if len(created_ids['ingredients']) > 2 else None
    if not sugar_id:
        return log_test("Recipe cross-conversion failure", False, "Sugar not found")
    
    try:
        payload = {
            "name": "Recipe with Sugar in ml (should fail)",
            "category": "Test",
            "yield_qty": 1,
            "yield_unit": "piece",
            "ingredients": [
                {"ingredient_id": sugar_id, "qty": 100, "unit": "ml"}  # Sugar has no density
            ],
            "packaging_items": [],
            "sub_recipes": []
        }
        resp = requests.post(f"{API_BASE}/recipes", json=payload)
        data = resp.json()
        
        if resp.status_code == 200 and 'id' in data:
            recipe_id = data['id']
            created_ids['recipes'].append(recipe_id)
            
            computed = data.get('computed', {})
            lines = computed.get('lines', [])
            
            if lines:
                line = lines[0]
                has_error = 'error' in line
                error_msg = line.get('error', '')
                line_cost_zero = line.get('line_cost', -1) == 0
                total_cost_computed = computed.get('total_cost', -1) >= 0
                has_density_error = 'Density required' in error_msg or 'density' in error_msg.lower()
                
                passed = has_error and line_cost_zero and total_cost_computed and has_density_error
                all_passed &= log_test(
                    "Recipe with Sugar in ml (no density) - should error gracefully",
                    passed,
                    f"Has error: {has_error}, Error msg: '{error_msg}', "
                    f"Line cost zero: {line_cost_zero}, Total computed: {total_cost_computed}"
                )
            else:
                all_passed &= log_test("Recipe with Sugar in ml", False, "No ingredient lines found")
        else:
            all_passed &= log_test("Recipe with Sugar in ml", False, f"Status: {resp.status_code}")
    except Exception as e:
        all_passed &= log_test("Recipe with Sugar in ml", False, f"Exception: {e}")
    
    return all_passed

def test_scenario_6_recipe_density_on_yield():
    """
    Scenario 6: Recipe with density on YIELD used as sub-recipe
    a) Build recipe "Chocolate Sauce Base" that yields 1500 ml with density 1.25, has real cost
    b) Build recipe "Ganache" that consumes 50 grams of "Chocolate Sauce Base" as sub_recipes
    c) Verify computed.subrecipe_lines[0].line_cost is > 0 and equals (50 / 1.25) * (base_cost / 1500)
    d) Also try qty:50 unit:"g" on a sub-recipe that has NO density → must return an error line
    """
    print("\n" + "="*80)
    print("SCENARIO 6: Recipe with Density on Yield (Sub-Recipe)")
    print("="*80)
    
    all_passed = True
    
    # Get Chocolate Sauce ingredient ID
    choc_id = created_ids['ingredients'][0] if created_ids['ingredients'] else None
    if not choc_id:
        return log_test("Recipe density on yield", False, "Chocolate Sauce ingredient not found")
    
    # Step 6a: Create "Chocolate Sauce Base" recipe with density on yield
    sauce_base_id = None
    try:
        payload = {
            "name": "Chocolate Sauce Base",
            "category": "Sauces",
            "yield_qty": 1500,
            "yield_unit": "ml",
            "density": 1.25,  # Density on the RECIPE
            "ingredients": [
                {"ingredient_id": choc_id, "qty": 500, "unit": "ml"}  # Using 500ml of chocolate sauce ingredient
            ],
            "packaging_items": [],
            "sub_recipes": [],
            "labour_cost": 0,
            "wastage_pct": 0
        }
        resp = requests.post(f"{API_BASE}/recipes", json=payload)
        data = resp.json()
        
        if resp.status_code == 200 and 'id' in data:
            sauce_base_id = data['id']
            created_ids['recipes'].append(sauce_base_id)
            
            computed = data.get('computed', {})
            base_cost = computed.get('total_cost', 0)
            
            # Expected: 500ml × 0.42 = 210
            expected_base_cost = 500 * 0.42
            
            passed = abs(base_cost - expected_base_cost) < 1
            all_passed &= log_test(
                "Create Chocolate Sauce Base (with density on recipe)",
                passed,
                f"Total cost: {base_cost:.2f} (expected {expected_base_cost:.2f}), "
                f"Density: {data.get('density')}, ID: {sauce_base_id}"
            )
        else:
            all_passed &= log_test("Create Chocolate Sauce Base", False, f"Status: {resp.status_code}")
            return False
    except Exception as e:
        all_passed &= log_test("Create Chocolate Sauce Base", False, f"Exception: {e}")
        return False
    
    # Step 6b & 6c: Create "Ganache" that consumes 50g of Chocolate Sauce Base
    try:
        payload = {
            "name": "Ganache",
            "category": "Desserts",
            "yield_qty": 1,
            "yield_unit": "piece",
            "ingredients": [],
            "packaging_items": [],
            "sub_recipes": [
                {"recipe_id": sauce_base_id, "qty": 50, "unit": "g"}  # Using 50g of sauce base
            ],
            "labour_cost": 0,
            "wastage_pct": 0
        }
        resp = requests.post(f"{API_BASE}/recipes", json=payload)
        data = resp.json()
        
        if resp.status_code == 200 and 'id' in data:
            ganache_id = data['id']
            created_ids['recipes'].append(ganache_id)
            
            computed = data.get('computed', {})
            subrecipe_lines = computed.get('subrecipe_lines', [])
            
            if subrecipe_lines:
                line = subrecipe_lines[0]
                actual_line_cost = line.get('line_cost', 0)
                
                # Expected: 50g = 50/1.25 = 40ml, cost = 40ml × (210/1500) = 40 × 0.14 = 5.6
                qty_in_ml = 50 / 1.25  # 40ml
                cost_per_ml = 210 / 1500  # 0.14
                expected_line_cost = qty_in_ml * cost_per_ml  # 5.6
                
                has_error = 'error' in line
                
                passed = not has_error and actual_line_cost > 0 and abs(actual_line_cost - expected_line_cost) < 0.1
                all_passed &= log_test(
                    "Ganache with 50g Chocolate Sauce Base (cross-conversion via recipe density)",
                    passed,
                    f"line_cost: {actual_line_cost:.2f} (expected {expected_line_cost:.2f}), "
                    f"Has error: {has_error}, ID: {ganache_id}"
                )
            else:
                all_passed &= log_test("Ganache sub-recipe line", False, "No sub-recipe lines found")
        else:
            all_passed &= log_test("Create Ganache", False, f"Status: {resp.status_code}")
    except Exception as e:
        all_passed &= log_test("Create Ganache", False, f"Exception: {e}")
    
    # Step 6d: Create a recipe without density, then try to use it by weight (should error)
    recipe_no_density_id = None
    try:
        payload = {
            "name": "Recipe Without Density",
            "category": "Test",
            "yield_qty": 1000,
            "yield_unit": "ml",
            # NO density field
            "ingredients": [
                {"ingredient_id": choc_id, "qty": 100, "unit": "ml"}
            ],
            "packaging_items": [],
            "sub_recipes": []
        }
        resp = requests.post(f"{API_BASE}/recipes", json=payload)
        data = resp.json()
        
        if resp.status_code == 200 and 'id' in data:
            recipe_no_density_id = data['id']
            created_ids['recipes'].append(recipe_no_density_id)
            
            # Now create another recipe that tries to use this by weight
            payload2 = {
                "name": "Recipe Using No-Density Sub by Weight",
                "category": "Test",
                "yield_qty": 1,
                "yield_unit": "piece",
                "ingredients": [],
                "packaging_items": [],
                "sub_recipes": [
                    {"recipe_id": recipe_no_density_id, "qty": 50, "unit": "g"}  # Should error
                ]
            }
            resp2 = requests.post(f"{API_BASE}/recipes", json=payload2)
            data2 = resp2.json()
            
            if resp2.status_code == 200 and 'id' in data2:
                recipe_id = data2['id']
                created_ids['recipes'].append(recipe_id)
                
                computed = data2.get('computed', {})
                subrecipe_lines = computed.get('subrecipe_lines', [])
                
                if subrecipe_lines:
                    line = subrecipe_lines[0]
                    has_error = 'error' in line
                    error_msg = line.get('error', '')
                    line_cost_zero = line.get('line_cost', -1) == 0
                    
                    passed = has_error and line_cost_zero
                    all_passed &= log_test(
                        "Sub-recipe without density used by weight (should error)",
                        passed,
                        f"Has error: {has_error}, Error msg: '{error_msg}', Line cost zero: {line_cost_zero}"
                    )
                else:
                    all_passed &= log_test("Sub-recipe without density", False, "No sub-recipe lines found")
            else:
                all_passed &= log_test("Recipe using no-density sub by weight", False, f"Status: {resp2.status_code}")
        else:
            all_passed &= log_test("Create recipe without density", False, f"Status: {resp.status_code}")
    except Exception as e:
        all_passed &= log_test("Sub-recipe without density test", False, f"Exception: {e}")
    
    return all_passed

def test_scenario_7_existing_phase2_flows():
    """
    Scenario 7: Existing Phase 2 flows still work
    a) Packaging CRUD & seed still works
    b) Sub-recipe recursive cascade (bump ingredient price → downstream recipes auto-recompute)
    c) Cycle detection still returns error rather than infinite recursion
    """
    print("\n" + "="*80)
    print("SCENARIO 7: Existing Phase 2 Flows Still Work")
    print("="*80)
    
    all_passed = True
    
    # Test 7a: Packaging seed
    try:
        resp = requests.post(f"{API_BASE}/seed/packaging")
        data = resp.json()
        
        passed = resp.status_code == 200 and data.get('inserted') == 17
        all_passed &= log_test(
            "Packaging seed still works",
            passed,
            f"Inserted: {data.get('inserted')} items"
        )
        
        # Get packaging for later use
        resp = requests.get(f"{API_BASE}/packaging")
        packaging_list = resp.json()
        if packaging_list:
            created_ids['packaging'].append(packaging_list[0]['id'])
    except Exception as e:
        all_passed &= log_test("Packaging seed", False, f"Exception: {e}")
    
    # Test 7b: Sub-recipe recursive cascade
    # We already have Chocolate Sauce ingredient, let's create a simple cascade
    choc_id = created_ids['ingredients'][0] if created_ids['ingredients'] else None
    if choc_id:
        try:
            # Create base recipe
            payload = {
                "name": "Base Syrup for Cascade Test",
                "category": "Syrups",
                "yield_qty": 1000,
                "yield_unit": "ml",
                "ingredients": [
                    {"ingredient_id": choc_id, "qty": 100, "unit": "ml"}
                ],
                "packaging_items": [],
                "sub_recipes": []
            }
            resp = requests.post(f"{API_BASE}/recipes", json=payload)
            base_recipe = resp.json()
            
            if resp.status_code == 200 and 'id' in base_recipe:
                base_id = base_recipe['id']
                created_ids['recipes'].append(base_id)
                
                initial_cost = base_recipe.get('computed', {}).get('total_cost', 0)
                
                # Create dependent recipe
                payload2 = {
                    "name": "Dependent Recipe for Cascade Test",
                    "category": "Beverages",
                    "yield_qty": 1,
                    "yield_unit": "piece",
                    "ingredients": [],
                    "packaging_items": [],
                    "sub_recipes": [
                        {"recipe_id": base_id, "qty": 50, "unit": "ml"}
                    ]
                }
                resp2 = requests.post(f"{API_BASE}/recipes", json=payload2)
                dependent_recipe = resp2.json()
                
                if resp2.status_code == 200 and 'id' in dependent_recipe:
                    dependent_id = dependent_recipe['id']
                    created_ids['recipes'].append(dependent_id)
                    
                    initial_dependent_cost = dependent_recipe.get('computed', {}).get('total_cost', 0)
                    
                    # Update Chocolate Sauce price
                    payload3 = {
                        "name": "Chocolate Sauce",
                        "category": "Sauces",
                        "purchase_qty": 1,
                        "purchase_unit": "l",
                        "purchase_price": 500,  # Changed from 420
                        "density": 1.25
                    }
                    resp3 = requests.put(f"{API_BASE}/ingredients/{choc_id}", json=payload3)
                    
                    if resp3.status_code == 200:
                        # Fetch recipes again to verify cascade
                        resp4 = requests.get(f"{API_BASE}/recipes")
                        all_recipes = resp4.json()
                        
                        updated_base = next((r for r in all_recipes if r['id'] == base_id), None)
                        updated_dependent = next((r for r in all_recipes if r['id'] == dependent_id), None)
                        
                        if updated_base and updated_dependent:
                            new_base_cost = updated_base.get('computed', {}).get('total_cost', 0)
                            new_dependent_cost = updated_dependent.get('computed', {}).get('total_cost', 0)
                            
                            # Costs should have changed
                            passed = new_base_cost != initial_cost and new_dependent_cost != initial_dependent_cost
                            all_passed &= log_test(
                                "Sub-recipe recursive cascade still works",
                                passed,
                                f"Base cost: {initial_cost:.2f} → {new_base_cost:.2f}, "
                                f"Dependent cost: {initial_dependent_cost:.2f} → {new_dependent_cost:.2f}"
                            )
                        else:
                            all_passed &= log_test("Cascade verification", False, "Recipes not found after update")
                    else:
                        all_passed &= log_test("Update ingredient for cascade", False, f"Status: {resp3.status_code}")
                else:
                    all_passed &= log_test("Create dependent recipe", False, f"Status: {resp2.status_code}")
            else:
                all_passed &= log_test("Create base recipe for cascade", False, f"Status: {resp.status_code}")
        except Exception as e:
            all_passed &= log_test("Sub-recipe cascade test", False, f"Exception: {e}")
    
    # Test 7c: Cycle detection
    try:
        # Create Recipe X
        payload = {
            "name": "Recipe X",
            "category": "Test",
            "yield_qty": 1,
            "yield_unit": "piece",
            "ingredients": [],
            "packaging_items": [],
            "sub_recipes": []
        }
        resp = requests.post(f"{API_BASE}/recipes", json=payload)
        recipe_x = resp.json()
        
        if resp.status_code == 200 and 'id' in recipe_x:
            x_id = recipe_x['id']
            created_ids['recipes'].append(x_id)
            
            # Create Recipe Y that references X
            payload2 = {
                "name": "Recipe Y",
                "category": "Test",
                "yield_qty": 1,
                "yield_unit": "piece",
                "ingredients": [],
                "packaging_items": [],
                "sub_recipes": [
                    {"recipe_id": x_id, "qty": 1, "unit": "piece"}
                ]
            }
            resp2 = requests.post(f"{API_BASE}/recipes", json=payload2)
            recipe_y = resp2.json()
            
            if resp2.status_code == 200 and 'id' in recipe_y:
                y_id = recipe_y['id']
                created_ids['recipes'].append(y_id)
                
                # Update X to reference Y (creating cycle)
                payload3 = {
                    "name": "Recipe X",
                    "category": "Test",
                    "yield_qty": 1,
                    "yield_unit": "piece",
                    "ingredients": [],
                    "packaging_items": [],
                    "sub_recipes": [
                        {"recipe_id": y_id, "qty": 1, "unit": "piece"}
                    ]
                }
                resp3 = requests.put(f"{API_BASE}/recipes/{x_id}", json=payload3)
                
                if resp3.status_code == 200:
                    # Fetch recipes to verify no crash
                    resp4 = requests.get(f"{API_BASE}/recipes")
                    
                    passed = resp4.status_code == 200
                    all_passed &= log_test(
                        "Cycle detection still works (no crash)",
                        passed,
                        f"GET recipes status: {resp4.status_code}"
                    )
                else:
                    all_passed &= log_test("Update recipe for cycle", False, f"Status: {resp3.status_code}")
            else:
                all_passed &= log_test("Create Recipe Y", False, f"Status: {resp2.status_code}")
        else:
            all_passed &= log_test("Create Recipe X", False, f"Status: {resp.status_code}")
    except Exception as e:
        all_passed &= log_test("Cycle detection test", False, f"Exception: {e}")
    
    return all_passed

def main():
    print("\n" + "="*80)
    print("DENSITY-BASED UNIT CONVERSION TESTING")
    print("Regulars Recipe Costing - June 2025 Update")
    print("="*80)
    print(f"Base URL: {BASE_URL}")
    print(f"API Base: {API_BASE}")
    print("="*80)
    
    results = {}
    
    try:
        # Run all test scenarios
        results['scenario_1'] = test_scenario_1_volume_purchased_with_density()
        results['scenario_2'] = test_scenario_2_weight_purchased_with_density()
        results['scenario_3'] = test_scenario_3_no_density()
        results['scenario_4'] = test_scenario_4_recipe_cross_conversion_with_density()
        results['scenario_5'] = test_scenario_5_recipe_cross_conversion_failure()
        results['scenario_6'] = test_scenario_6_recipe_density_on_yield()
        results['scenario_7'] = test_scenario_7_existing_phase2_flows()
        
    finally:
        # Always cleanup
        cleanup()
    
    # Summary
    print("\n" + "="*80)
    print("TEST SUMMARY")
    print("="*80)
    
    total = len(results)
    passed = sum(1 for v in results.values() if v)
    
    for test_name, result in results.items():
        status = "✅ PASS" if result else "❌ FAIL"
        print(f"{status}: {test_name}")
    
    print("="*80)
    print(f"TOTAL: {passed}/{total} test scenarios passed")
    print("="*80)
    
    return passed == total

if __name__ == "__main__":
    success = main()
    exit(0 if success else 1)
