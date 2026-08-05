#!/usr/bin/env python3
"""
Comprehensive backend test for Regulars Recipe Costing Phase 2
Tests all CRUD operations, recursive sub-recipe cost cascade, cycle detection, and unit mismatch handling.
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
    
    # Delete recipes first (they reference ingredients and packaging)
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

def test_health():
    """Test health endpoint"""
    try:
        resp = requests.get(f"{API_BASE}/health")
        data = resp.json()
        return log_test("Health Check", resp.status_code == 200 and data.get('ok') == True, 
                       f"Status: {resp.status_code}, Response: {data}")
    except Exception as e:
        return log_test("Health Check", False, f"Exception: {e}")

def test_ingredients_crud():
    """Test Ingredients CRUD with derived costs"""
    print("\n" + "="*80)
    print("TEST SUITE: Ingredients CRUD + Derived Costs")
    print("="*80)
    
    all_passed = True
    
    # Test 1: Create ingredient with kg unit (should derive cost_per_gram)
    try:
        payload = {
            "name": "White Sugar",
            "category": "Sweeteners",
            "supplier": "Local Supplier",
            "purchase_qty": 5,
            "purchase_unit": "kg",
            "purchase_price": 240
        }
        resp = requests.post(f"{API_BASE}/ingredients", json=payload)
        data = resp.json()
        
        if resp.status_code == 200 and 'id' in data:
            sugar_id = data['id']
            created_ids['ingredients'].append(sugar_id)
            
            # Verify derived cost_per_gram = 240 / (5 * 1000) = 0.048
            expected_cpg = 240 / 5000
            actual_cpg = data.get('cost_per_gram')
            
            passed = (abs(actual_cpg - expected_cpg) < 0.001 and 
                     data.get('cost_per_ml') is None and 
                     data.get('cost_per_piece') is None)
            all_passed &= log_test("Create ingredient (kg) with cost_per_gram", passed,
                                  f"Expected: {expected_cpg:.4f}, Got: {actual_cpg}, ID: {sugar_id}")
        else:
            all_passed &= log_test("Create ingredient (kg)", False, f"Status: {resp.status_code}, Response: {data}")
    except Exception as e:
        all_passed &= log_test("Create ingredient (kg)", False, f"Exception: {e}")
    
    # Test 2: Create ingredient with ml unit (should derive cost_per_ml)
    try:
        payload = {
            "name": "Vanilla Extract",
            "category": "Flavors",
            "supplier": "Premium Supplier",
            "purchase_qty": 100,
            "purchase_unit": "ml",
            "purchase_price": 450
        }
        resp = requests.post(f"{API_BASE}/ingredients", json=payload)
        data = resp.json()
        
        if resp.status_code == 200 and 'id' in data:
            vanilla_id = data['id']
            created_ids['ingredients'].append(vanilla_id)
            
            # Verify cost_per_ml = 450 / 100 = 4.5
            expected_cpm = 450 / 100
            actual_cpm = data.get('cost_per_ml')
            
            passed = (abs(actual_cpm - expected_cpm) < 0.001 and 
                     data.get('cost_per_gram') is None and 
                     data.get('cost_per_piece') is None)
            all_passed &= log_test("Create ingredient (ml) with cost_per_ml", passed,
                                  f"Expected: {expected_cpm:.4f}, Got: {actual_cpm}, ID: {vanilla_id}")
        else:
            all_passed &= log_test("Create ingredient (ml)", False, f"Status: {resp.status_code}")
    except Exception as e:
        all_passed &= log_test("Create ingredient (ml)", False, f"Exception: {e}")
    
    # Test 3: Create ingredient with litre unit (should derive cost_per_ml)
    try:
        payload = {
            "name": "Whole Milk",
            "category": "Dairy",
            "supplier": "Dairy Farm",
            "purchase_qty": 1,
            "purchase_unit": "l",
            "purchase_price": 68
        }
        resp = requests.post(f"{API_BASE}/ingredients", json=payload)
        data = resp.json()
        
        if resp.status_code == 200 and 'id' in data:
            milk_id = data['id']
            created_ids['ingredients'].append(milk_id)
            
            # Verify cost_per_ml = 68 / 1000 = 0.068
            expected_cpm = 68 / 1000
            actual_cpm = data.get('cost_per_ml')
            
            passed = (abs(actual_cpm - expected_cpm) < 0.001 and 
                     data.get('cost_per_gram') is None and 
                     data.get('cost_per_piece') is None)
            all_passed &= log_test("Create ingredient (litre) with cost_per_ml", passed,
                                  f"Expected: {expected_cpm:.4f}, Got: {actual_cpm}, ID: {milk_id}")
        else:
            all_passed &= log_test("Create ingredient (litre)", False, f"Status: {resp.status_code}")
    except Exception as e:
        all_passed &= log_test("Create ingredient (litre)", False, f"Exception: {e}")
    
    # Test 4: Create ingredient with piece unit (should derive cost_per_piece)
    try:
        payload = {
            "name": "Eggs",
            "category": "Dairy",
            "supplier": "Farm Fresh",
            "purchase_qty": 30,
            "purchase_unit": "piece",
            "purchase_price": 210
        }
        resp = requests.post(f"{API_BASE}/ingredients", json=payload)
        data = resp.json()
        
        if resp.status_code == 200 and 'id' in data:
            egg_id = data['id']
            created_ids['ingredients'].append(egg_id)
            
            # Verify cost_per_piece = 210 / 30 = 7
            expected_cpp = 210 / 30
            actual_cpp = data.get('cost_per_piece')
            
            passed = (abs(actual_cpp - expected_cpp) < 0.001 and 
                     data.get('cost_per_gram') is None and 
                     data.get('cost_per_ml') is None)
            all_passed &= log_test("Create ingredient (piece) with cost_per_piece", passed,
                                  f"Expected: {expected_cpp:.4f}, Got: {actual_cpp}, ID: {egg_id}")
        else:
            all_passed &= log_test("Create ingredient (piece)", False, f"Status: {resp.status_code}")
    except Exception as e:
        all_passed &= log_test("Create ingredient (piece)", False, f"Exception: {e}")
    
    # Test 5: GET all ingredients
    try:
        resp = requests.get(f"{API_BASE}/ingredients")
        data = resp.json()
        passed = resp.status_code == 200 and isinstance(data, list) and len(data) >= 4
        all_passed &= log_test("GET all ingredients", passed, f"Count: {len(data)}")
    except Exception as e:
        all_passed &= log_test("GET all ingredients", False, f"Exception: {e}")
    
    # Test 6: UPDATE ingredient (change sugar price from 240 to 500)
    if created_ids['ingredients']:
        try:
            sugar_id = created_ids['ingredients'][0]
            payload = {
                "name": "White Sugar",
                "category": "Sweeteners",
                "supplier": "Local Supplier",
                "purchase_qty": 5,
                "purchase_unit": "kg",
                "purchase_price": 500  # Changed from 240
            }
            resp = requests.put(f"{API_BASE}/ingredients/{sugar_id}", json=payload)
            data = resp.json()
            
            # Verify new cost_per_gram = 500 / 5000 = 0.1
            expected_cpg = 500 / 5000
            actual_cpg = data.get('cost_per_gram')
            
            passed = resp.status_code == 200 and abs(actual_cpg - expected_cpg) < 0.001
            all_passed &= log_test("UPDATE ingredient (price change)", passed,
                                  f"New cost_per_gram: {actual_cpg:.4f} (expected {expected_cpg:.4f})")
        except Exception as e:
            all_passed &= log_test("UPDATE ingredient", False, f"Exception: {e}")
    
    # Test 7: Duplicate ingredient
    if created_ids['ingredients']:
        try:
            orig_id = created_ids['ingredients'][0]
            resp = requests.post(f"{API_BASE}/ingredients/{orig_id}/duplicate")
            data = resp.json()
            
            if resp.status_code == 200 and 'id' in data:
                dup_id = data['id']
                created_ids['ingredients'].append(dup_id)
                
                passed = ' (copy)' in data.get('name', '') and dup_id != orig_id
                all_passed &= log_test("Duplicate ingredient", passed,
                                      f"Original: {orig_id}, Duplicate: {dup_id}, Name: {data.get('name')}")
            else:
                all_passed &= log_test("Duplicate ingredient", False, f"Status: {resp.status_code}")
        except Exception as e:
            all_passed &= log_test("Duplicate ingredient", False, f"Exception: {e}")
    
    # Test 8: GET ingredient usage (will test after creating recipes)
    
    return all_passed

def test_packaging_crud():
    """Test Packaging CRUD and seed defaults"""
    print("\n" + "="*80)
    print("TEST SUITE: Packaging CRUD + Seed Defaults")
    print("="*80)
    
    all_passed = True
    
    # Test 1: Seed packaging defaults
    try:
        resp = requests.post(f"{API_BASE}/seed/packaging")
        data = resp.json()
        
        passed = resp.status_code == 200 and data.get('inserted') == 17
        all_passed &= log_test("Seed packaging defaults", passed,
                              f"Inserted: {data.get('inserted')} items")
    except Exception as e:
        all_passed &= log_test("Seed packaging defaults", False, f"Exception: {e}")
    
    # Test 2: GET all packaging
    try:
        resp = requests.get(f"{API_BASE}/packaging")
        data = resp.json()
        
        if resp.status_code == 200 and isinstance(data, list) and len(data) >= 17:
            # Find Paper Cup 12oz and verify cost_per_piece
            paper_cup = next((p for p in data if 'Paper Cup 12oz' in p.get('name', '')), None)
            if paper_cup:
                created_ids['packaging'].append(paper_cup['id'])
                # Expected: 380 / 100 = 3.8
                expected_cpp = 380 / 100
                actual_cpp = paper_cup.get('cost_per_piece')
                
                passed = abs(actual_cpp - expected_cpp) < 0.001
                all_passed &= log_test("GET packaging with cost_per_piece", passed,
                                      f"Paper Cup 12oz cost_per_piece: {actual_cpp:.2f} (expected {expected_cpp:.2f})")
            else:
                all_passed &= log_test("GET packaging", False, "Paper Cup 12oz not found")
        else:
            all_passed &= log_test("GET packaging", False, f"Status: {resp.status_code}, Count: {len(data) if isinstance(data, list) else 0}")
    except Exception as e:
        all_passed &= log_test("GET packaging", False, f"Exception: {e}")
    
    # Test 3: Create custom packaging
    try:
        payload = {
            "name": "Custom Box",
            "category": "Packaging",
            "purchase_qty": 50,
            "purchase_price": 500
        }
        resp = requests.post(f"{API_BASE}/packaging", json=payload)
        data = resp.json()
        
        if resp.status_code == 200 and 'id' in data:
            pkg_id = data['id']
            created_ids['packaging'].append(pkg_id)
            
            # Verify cost_per_piece = 500 / 50 = 10
            expected_cpp = 500 / 50
            actual_cpp = data.get('cost_per_piece')
            
            passed = abs(actual_cpp - expected_cpp) < 0.001 and data.get('purchase_unit') == 'piece'
            all_passed &= log_test("Create custom packaging", passed,
                                  f"cost_per_piece: {actual_cpp:.2f}, purchase_unit: {data.get('purchase_unit')}")
        else:
            all_passed &= log_test("Create custom packaging", False, f"Status: {resp.status_code}")
    except Exception as e:
        all_passed &= log_test("Create custom packaging", False, f"Exception: {e}")
    
    # Test 4: UPDATE packaging
    if len(created_ids['packaging']) > 1:
        try:
            pkg_id = created_ids['packaging'][1]
            payload = {
                "name": "Custom Box Updated",
                "category": "Packaging",
                "purchase_qty": 40,
                "purchase_price": 500
            }
            resp = requests.put(f"{API_BASE}/packaging/{pkg_id}", json=payload)
            data = resp.json()
            
            # Verify new cost_per_piece = 500 / 40 = 12.5
            expected_cpp = 500 / 40
            actual_cpp = data.get('cost_per_piece')
            
            passed = resp.status_code == 200 and abs(actual_cpp - expected_cpp) < 0.001
            all_passed &= log_test("UPDATE packaging", passed,
                                  f"New cost_per_piece: {actual_cpp:.2f}")
        except Exception as e:
            all_passed &= log_test("UPDATE packaging", False, f"Exception: {e}")
    
    # Test 5: Duplicate packaging
    if created_ids['packaging']:
        try:
            orig_id = created_ids['packaging'][0]
            resp = requests.post(f"{API_BASE}/packaging/{orig_id}/duplicate")
            data = resp.json()
            
            if resp.status_code == 200 and 'id' in data:
                dup_id = data['id']
                created_ids['packaging'].append(dup_id)
                
                passed = ' (copy)' in data.get('name', '') and dup_id != orig_id
                all_passed &= log_test("Duplicate packaging", passed,
                                      f"Name: {data.get('name')}")
            else:
                all_passed &= log_test("Duplicate packaging", False, f"Status: {resp.status_code}")
        except Exception as e:
            all_passed &= log_test("Duplicate packaging", False, f"Exception: {e}")
    
    return all_passed

def test_recipes_basic_crud():
    """Test basic Recipe CRUD operations"""
    print("\n" + "="*80)
    print("TEST SUITE: Recipes Basic CRUD")
    print("="*80)
    
    all_passed = True
    
    # Get ingredient and packaging IDs
    sugar_id = created_ids['ingredients'][0] if created_ids['ingredients'] else None
    vanilla_id = created_ids['ingredients'][1] if len(created_ids['ingredients']) > 1 else None
    cup_id = created_ids['packaging'][0] if created_ids['packaging'] else None
    
    if not (sugar_id and vanilla_id and cup_id):
        return log_test("Recipes Basic CRUD", False, "Missing required ingredients or packaging")
    
    # Test 1: Create a simple recipe (Vanilla Syrup)
    try:
        payload = {
            "name": "Vanilla Syrup",
            "category": "Syrups",
            "yield_qty": 1500,
            "yield_unit": "ml",
            "yield_label": "ml",
            "notes": "Basic vanilla syrup for beverages",
            "prep_time_min": 10,
            "cook_time_min": 15,
            "ingredients": [
                {"ingredient_id": sugar_id, "qty": 800, "unit": "g"},
                {"ingredient_id": vanilla_id, "qty": 30, "unit": "ml"}
            ],
            "packaging_items": [],
            "sub_recipes": [],
            "labour_cost": 0,
            "wastage_pct": 0,
            "selling_price": None,
            "target_food_cost_pct": None
        }
        resp = requests.post(f"{API_BASE}/recipes", json=payload)
        data = resp.json()
        
        if resp.status_code == 200 and 'id' in data:
            syrup_id = data['id']
            created_ids['recipes'].append(syrup_id)
            
            computed = data.get('computed', {})
            # Sugar: 800g * 0.1 (cost_per_gram after update) = 80
            # Vanilla: 30ml * 4.5 (cost_per_ml) = 135
            # Total: 215
            # Cost per ml: 215 / 1500 = 0.1433
            
            expected_total = 80 + 135  # 215
            actual_total = computed.get('total_cost', 0)
            expected_cpu = expected_total / 1500
            actual_cpu = computed.get('cost_per_yield_unit', 0)
            
            passed = (abs(actual_total - expected_total) < 1 and 
                     abs(actual_cpu - expected_cpu) < 0.01)
            all_passed &= log_test("Create recipe (Vanilla Syrup)", passed,
                                  f"Total cost: {actual_total:.2f} (expected ~{expected_total:.2f}), Cost/ml: {actual_cpu:.4f}")
        else:
            all_passed &= log_test("Create recipe (Vanilla Syrup)", False, f"Status: {resp.status_code}")
    except Exception as e:
        all_passed &= log_test("Create recipe (Vanilla Syrup)", False, f"Exception: {e}")
    
    # Test 2: GET all recipes
    try:
        resp = requests.get(f"{API_BASE}/recipes")
        data = resp.json()
        
        passed = resp.status_code == 200 and isinstance(data, list) and len(data) >= 1
        all_passed &= log_test("GET all recipes", passed, f"Count: {len(data)}")
    except Exception as e:
        all_passed &= log_test("GET all recipes", False, f"Exception: {e}")
    
    # Test 3: UPDATE recipe
    if created_ids['recipes']:
        try:
            syrup_id = created_ids['recipes'][0]
            payload = {
                "name": "Vanilla Syrup Premium",
                "category": "Syrups",
                "yield_qty": 1500,
                "yield_unit": "ml",
                "yield_label": "ml",
                "notes": "Premium vanilla syrup",
                "prep_time_min": 15,
                "cook_time_min": 20,
                "ingredients": [
                    {"ingredient_id": sugar_id, "qty": 800, "unit": "g"},
                    {"ingredient_id": vanilla_id, "qty": 40, "unit": "ml"}  # Increased from 30
                ],
                "packaging_items": [],
                "sub_recipes": [],
                "labour_cost": 0,
                "wastage_pct": 0,
                "selling_price": None,
                "target_food_cost_pct": None
            }
            resp = requests.put(f"{API_BASE}/recipes/{syrup_id}", json=payload)
            data = resp.json()
            
            computed = data.get('computed', {})
            # Sugar: 800g * 0.1 = 80
            # Vanilla: 40ml * 4.5 = 180
            # Total: 260
            expected_total = 80 + 180
            actual_total = computed.get('total_cost', 0)
            
            passed = resp.status_code == 200 and abs(actual_total - expected_total) < 1
            all_passed &= log_test("UPDATE recipe", passed,
                                  f"New total cost: {actual_total:.2f} (expected ~{expected_total:.2f})")
        except Exception as e:
            all_passed &= log_test("UPDATE recipe", False, f"Exception: {e}")
    
    # Test 4: Duplicate recipe
    if created_ids['recipes']:
        try:
            orig_id = created_ids['recipes'][0]
            resp = requests.post(f"{API_BASE}/recipes/{orig_id}/duplicate")
            data = resp.json()
            
            if resp.status_code == 200 and 'id' in data:
                dup_id = data['id']
                created_ids['recipes'].append(dup_id)
                
                passed = ' (copy)' in data.get('name', '') and dup_id != orig_id
                all_passed &= log_test("Duplicate recipe", passed,
                                      f"Name: {data.get('name')}")
            else:
                all_passed &= log_test("Duplicate recipe", False, f"Status: {resp.status_code}")
        except Exception as e:
            all_passed &= log_test("Duplicate recipe", False, f"Exception: {e}")
    
    return all_passed

def test_recursive_subrecipe_cascade():
    """Test the CRITICAL recursive sub-recipe cost cascade"""
    print("\n" + "="*80)
    print("TEST SUITE: CRITICAL - Recursive Sub-Recipe Cost Cascade")
    print("="*80)
    
    all_passed = True
    
    # First, reset sugar price to 240 for this test
    sugar_id = created_ids['ingredients'][0] if created_ids['ingredients'] else None
    vanilla_id = created_ids['ingredients'][1] if len(created_ids['ingredients']) > 1 else None
    milk_id = created_ids['ingredients'][2] if len(created_ids['ingredients']) > 2 else None
    cup_id = created_ids['packaging'][0] if created_ids['packaging'] else None
    
    if not all([sugar_id, vanilla_id, milk_id, cup_id]):
        return log_test("Recursive Cascade", False, "Missing required ingredients or packaging")
    
    # Reset sugar to 240
    try:
        payload = {
            "name": "White Sugar",
            "category": "Sweeteners",
            "supplier": "Local Supplier",
            "purchase_qty": 5,
            "purchase_unit": "kg",
            "purchase_price": 240
        }
        requests.put(f"{API_BASE}/ingredients/{sugar_id}", json=payload)
    except Exception:
        pass
    
    # Step 1: Create Vanilla Syrup recipe
    syrup_id = None
    try:
        payload = {
            "name": "Vanilla Syrup Base",
            "category": "Syrups",
            "yield_qty": 1500,
            "yield_unit": "ml",
            "yield_label": "ml",
            "notes": "Base syrup for cascade test",
            "ingredients": [
                {"ingredient_id": sugar_id, "qty": 800, "unit": "g"},
                {"ingredient_id": vanilla_id, "qty": 30, "unit": "ml"}
            ],
            "packaging_items": [],
            "sub_recipes": [],
            "labour_cost": 0,
            "wastage_pct": 0
        }
        resp = requests.post(f"{API_BASE}/recipes", json=payload)
        data = resp.json()
        
        if resp.status_code == 200 and 'id' in data:
            syrup_id = data['id']
            created_ids['recipes'].append(syrup_id)
            
            computed = data.get('computed', {})
            # Sugar: 800g * 0.048 = 38.4
            # Vanilla: 30ml * 4.5 = 135
            # Total: 173.4
            # Cost per ml: 173.4 / 1500 = 0.1156
            
            expected_total = 38.4 + 135
            actual_total = computed.get('total_cost', 0)
            expected_cpu = expected_total / 1500
            actual_cpu = computed.get('cost_per_yield_unit', 0)
            
            passed = (abs(actual_total - expected_total) < 1 and 
                     abs(actual_cpu - expected_cpu) < 0.01)
            all_passed &= log_test("Create Vanilla Syrup (base recipe)", passed,
                                  f"Total: {actual_total:.2f} (expected {expected_total:.2f}), Cost/ml: {actual_cpu:.4f} (expected {expected_cpu:.4f})")
        else:
            all_passed &= log_test("Create Vanilla Syrup", False, f"Status: {resp.status_code}")
            return False
    except Exception as e:
        all_passed &= log_test("Create Vanilla Syrup", False, f"Exception: {e}")
        return False
    
    # Step 2: Create Vanilla Latte that uses Vanilla Syrup as sub-recipe
    latte_id = None
    try:
        payload = {
            "name": "Vanilla Latte",
            "category": "Classics",
            "yield_qty": 1,
            "yield_unit": "piece",
            "yield_label": "serving",
            "notes": "Classic vanilla latte",
            "ingredients": [
                {"ingredient_id": milk_id, "qty": 180, "unit": "ml"}
            ],
            "packaging_items": [
                {"packaging_id": cup_id, "qty": 1}
            ],
            "sub_recipes": [
                {"recipe_id": syrup_id, "qty": 20, "unit": "ml"}
            ],
            "labour_cost": 0,
            "wastage_pct": 0,
            "selling_price": 180,
            "target_food_cost_pct": None
        }
        resp = requests.post(f"{API_BASE}/recipes", json=payload)
        data = resp.json()
        
        if resp.status_code == 200 and 'id' in data:
            latte_id = data['id']
            created_ids['recipes'].append(latte_id)
            
            computed = data.get('computed', {})
            # Milk: 180ml * 0.068 = 12.24
            # Syrup: 20ml * 0.1156 = 2.312
            # Cup: 1 * 3.8 = 3.8
            # Total: 18.352
            # Food cost %: 18.352 / 180 * 100 = 10.2%
            
            milk_cost = 180 * 0.068
            syrup_cost = 20 * 0.1156
            cup_cost = 3.8
            expected_total = milk_cost + syrup_cost + cup_cost
            actual_total = computed.get('total_cost', 0)
            actual_food_cost_pct = computed.get('food_cost_pct', 0)
            expected_food_cost_pct = (expected_total / 180) * 100
            
            passed = (abs(actual_total - expected_total) < 1 and 
                     abs(actual_food_cost_pct - expected_food_cost_pct) < 1)
            all_passed &= log_test("Create Vanilla Latte (with sub-recipe)", passed,
                                  f"Total: {actual_total:.2f} (expected {expected_total:.2f}), Food cost: {actual_food_cost_pct:.1f}% (expected {expected_food_cost_pct:.1f}%)")
        else:
            all_passed &= log_test("Create Vanilla Latte", False, f"Status: {resp.status_code}")
            return False
    except Exception as e:
        all_passed &= log_test("Create Vanilla Latte", False, f"Exception: {e}")
        return False
    
    # Step 3: THE CRITICAL TEST - Update sugar price and verify cascade
    try:
        payload = {
            "name": "White Sugar",
            "category": "Sweeteners",
            "supplier": "Local Supplier",
            "purchase_qty": 5,
            "purchase_unit": "kg",
            "purchase_price": 500  # Changed from 240 to 500
        }
        resp = requests.put(f"{API_BASE}/ingredients/{sugar_id}", json=payload)
        
        if resp.status_code == 200:
            all_passed &= log_test("Update sugar price (240 → 500)", True, "Price updated successfully")
        else:
            all_passed &= log_test("Update sugar price", False, f"Status: {resp.status_code}")
            return False
    except Exception as e:
        all_passed &= log_test("Update sugar price", False, f"Exception: {e}")
        return False
    
    # Step 4: Verify Vanilla Syrup cost updated automatically
    try:
        resp = requests.get(f"{API_BASE}/recipes")
        data = resp.json()
        
        syrup = next((r for r in data if r['id'] == syrup_id), None)
        if syrup:
            computed = syrup.get('computed', {})
            # Sugar: 800g * 0.1 (new cost_per_gram) = 80
            # Vanilla: 30ml * 4.5 = 135
            # Total: 215
            # Cost per ml: 215 / 1500 = 0.1433
            
            expected_total = 80 + 135
            actual_total = computed.get('total_cost', 0)
            expected_cpu = expected_total / 1500
            actual_cpu = computed.get('cost_per_yield_unit', 0)
            
            passed = (abs(actual_total - expected_total) < 1 and 
                     abs(actual_cpu - expected_cpu) < 0.01)
            all_passed &= log_test("Vanilla Syrup auto-recomputed after sugar price change", passed,
                                  f"New total: {actual_total:.2f} (expected {expected_total:.2f}), New cost/ml: {actual_cpu:.4f} (expected {expected_cpu:.4f})")
        else:
            all_passed &= log_test("Vanilla Syrup recompute", False, "Syrup not found")
    except Exception as e:
        all_passed &= log_test("Vanilla Syrup recompute", False, f"Exception: {e}")
    
    # Step 5: Verify Vanilla Latte cost cascaded automatically
    try:
        resp = requests.get(f"{API_BASE}/recipes")
        data = resp.json()
        
        latte = next((r for r in data if r['id'] == latte_id), None)
        if latte:
            computed = latte.get('computed', {})
            # Milk: 180ml * 0.068 = 12.24
            # Syrup: 20ml * 0.1433 (new cost) = 2.866
            # Cup: 1 * 3.8 = 3.8
            # Total: 18.906
            # Food cost %: 18.906 / 180 * 100 = 10.5%
            
            milk_cost = 180 * 0.068
            syrup_cost = 20 * 0.1433
            cup_cost = 3.8
            expected_total = milk_cost + syrup_cost + cup_cost
            actual_total = computed.get('total_cost', 0)
            actual_subrecipe_cost = computed.get('subrecipe_cost', 0)
            actual_food_cost_pct = computed.get('food_cost_pct', 0)
            expected_food_cost_pct = (expected_total / 180) * 100
            
            passed = (abs(actual_total - expected_total) < 1 and 
                     abs(actual_subrecipe_cost - syrup_cost) < 0.5 and
                     abs(actual_food_cost_pct - expected_food_cost_pct) < 1)
            all_passed &= log_test("Vanilla Latte CASCADE VERIFIED - cost updated automatically", passed,
                                  f"New total: {actual_total:.2f} (expected {expected_total:.2f}), Subrecipe cost: {actual_subrecipe_cost:.2f} (expected {syrup_cost:.2f}), Food cost: {actual_food_cost_pct:.1f}% (expected {expected_food_cost_pct:.1f}%)")
        else:
            all_passed &= log_test("Vanilla Latte cascade", False, "Latte not found")
    except Exception as e:
        all_passed &= log_test("Vanilla Latte cascade", False, f"Exception: {e}")
    
    return all_passed

def test_cycle_detection():
    """Test cycle detection in sub-recipes"""
    print("\n" + "="*80)
    print("TEST SUITE: Cycle Detection")
    print("="*80)
    
    all_passed = True
    
    # Create Recipe A
    recipe_a_id = None
    try:
        payload = {
            "name": "Recipe A",
            "category": "Test",
            "yield_qty": 1,
            "yield_unit": "piece",
            "ingredients": [],
            "packaging_items": [],
            "sub_recipes": []
        }
        resp = requests.post(f"{API_BASE}/recipes", json=payload)
        data = resp.json()
        
        if resp.status_code == 200 and 'id' in data:
            recipe_a_id = data['id']
            created_ids['recipes'].append(recipe_a_id)
            all_passed &= log_test("Create Recipe A", True, f"ID: {recipe_a_id}")
        else:
            all_passed &= log_test("Create Recipe A", False, f"Status: {resp.status_code}")
            return False
    except Exception as e:
        all_passed &= log_test("Create Recipe A", False, f"Exception: {e}")
        return False
    
    # Create Recipe B that references A
    recipe_b_id = None
    try:
        payload = {
            "name": "Recipe B",
            "category": "Test",
            "yield_qty": 1,
            "yield_unit": "piece",
            "ingredients": [],
            "packaging_items": [],
            "sub_recipes": [
                {"recipe_id": recipe_a_id, "qty": 1, "unit": "piece"}
            ]
        }
        resp = requests.post(f"{API_BASE}/recipes", json=payload)
        data = resp.json()
        
        if resp.status_code == 200 and 'id' in data:
            recipe_b_id = data['id']
            created_ids['recipes'].append(recipe_b_id)
            all_passed &= log_test("Create Recipe B (references A)", True, f"ID: {recipe_b_id}")
        else:
            all_passed &= log_test("Create Recipe B", False, f"Status: {resp.status_code}")
            return False
    except Exception as e:
        all_passed &= log_test("Create Recipe B", False, f"Exception: {e}")
        return False
    
    # Update Recipe A to reference B (creating a cycle)
    try:
        payload = {
            "name": "Recipe A",
            "category": "Test",
            "yield_qty": 1,
            "yield_unit": "piece",
            "ingredients": [],
            "packaging_items": [],
            "sub_recipes": [
                {"recipe_id": recipe_b_id, "qty": 1, "unit": "piece"}
            ]
        }
        resp = requests.put(f"{API_BASE}/recipes/{recipe_a_id}", json=payload)
        data = resp.json()
        
        if resp.status_code == 200:
            all_passed &= log_test("Update Recipe A to reference B (cycle created)", True, "Update successful")
        else:
            all_passed &= log_test("Update Recipe A", False, f"Status: {resp.status_code}")
            return False
    except Exception as e:
        all_passed &= log_test("Update Recipe A", False, f"Exception: {e}")
        return False
    
    # Verify cycle is detected when fetching recipes
    try:
        resp = requests.get(f"{API_BASE}/recipes")
        data = resp.json()
        
        recipe_a = next((r for r in data if r['id'] == recipe_a_id), None)
        recipe_b = next((r for r in data if r['id'] == recipe_b_id), None)
        
        if recipe_a and recipe_b:
            computed_a = recipe_a.get('computed', {})
            computed_b = recipe_b.get('computed', {})
            
            # Check if either has an error indicating circular reference
            has_cycle_error = (
                'error' in computed_a or 
                'error' in computed_b or
                any('error' in line for line in computed_a.get('subrecipe_lines', [])) or
                any('error' in line for line in computed_b.get('subrecipe_lines', []))
            )
            
            passed = resp.status_code == 200 and has_cycle_error
            all_passed &= log_test("Cycle detection - no stack overflow", passed,
                                  f"Status: {resp.status_code}, Cycle error detected: {has_cycle_error}")
        else:
            all_passed &= log_test("Cycle detection", False, "Recipes not found")
    except Exception as e:
        all_passed &= log_test("Cycle detection", False, f"Exception: {e}")
    
    # Test self-reference guard
    try:
        payload = {
            "name": "Recipe Self",
            "category": "Test",
            "yield_qty": 1,
            "yield_unit": "piece",
            "ingredients": [],
            "packaging_items": [],
            "sub_recipes": []
        }
        resp = requests.post(f"{API_BASE}/recipes", json=payload)
        data = resp.json()
        
        if resp.status_code == 200 and 'id' in data:
            self_id = data['id']
            created_ids['recipes'].append(self_id)
            
            # Try to update it to reference itself
            payload['sub_recipes'] = [{"recipe_id": self_id, "qty": 1, "unit": "piece"}]
            resp = requests.put(f"{API_BASE}/recipes/{self_id}", json=payload)
            data = resp.json()
            
            # After save, self-reference should be filtered out
            sub_recipes = data.get('sub_recipes', [])
            passed = resp.status_code == 200 and len(sub_recipes) == 0
            all_passed &= log_test("Self-reference guard", passed,
                                  f"Sub-recipes after self-reference attempt: {len(sub_recipes)}")
        else:
            all_passed &= log_test("Self-reference guard", False, f"Status: {resp.status_code}")
    except Exception as e:
        all_passed &= log_test("Self-reference guard", False, f"Exception: {e}")
    
    return all_passed

def test_unit_mismatch():
    """Test unit mismatch handling"""
    print("\n" + "="*80)
    print("TEST SUITE: Unit Mismatch Handling")
    print("="*80)
    
    all_passed = True
    
    # Get a piece-based ingredient (Eggs)
    egg_id = created_ids['ingredients'][3] if len(created_ids['ingredients']) > 3 else None
    
    if not egg_id:
        return log_test("Unit Mismatch", False, "Egg ingredient not found")
    
    # Create a recipe that uses piece ingredient with ml unit (mismatch)
    try:
        payload = {
            "name": "Unit Mismatch Test",
            "category": "Test",
            "yield_qty": 1,
            "yield_unit": "piece",
            "ingredients": [
                {"ingredient_id": egg_id, "qty": 100, "unit": "ml"}  # Mismatch: egg is piece, using ml
            ],
            "packaging_items": [],
            "sub_recipes": []
        }
        resp = requests.post(f"{API_BASE}/recipes", json=payload)
        data = resp.json()
        
        if resp.status_code == 200 and 'id' in data:
            mismatch_id = data['id']
            created_ids['recipes'].append(mismatch_id)
            
            computed = data.get('computed', {})
            lines = computed.get('lines', [])
            
            if lines:
                line = lines[0]
                has_error = 'error' in line
                line_cost_zero = line.get('line_cost', -1) == 0
                total_cost_computed = computed.get('total_cost', -1) >= 0
                
                passed = has_error and line_cost_zero and total_cost_computed
                all_passed &= log_test("Unit mismatch handling", passed,
                                      f"Error in line: {has_error}, Line cost zero: {line_cost_zero}, Total computed: {total_cost_computed}, Error msg: {line.get('error', 'N/A')}")
            else:
                all_passed &= log_test("Unit mismatch handling", False, "No ingredient lines found")
        else:
            all_passed &= log_test("Unit mismatch handling", False, f"Status: {resp.status_code}")
    except Exception as e:
        all_passed &= log_test("Unit mismatch handling", False, f"Exception: {e}")
    
    return all_passed

def test_usage_lookups():
    """Test ingredient and recipe usage lookups"""
    print("\n" + "="*80)
    print("TEST SUITE: Usage Lookups")
    print("="*80)
    
    all_passed = True
    
    # Test ingredient usage
    if created_ids['ingredients']:
        try:
            sugar_id = created_ids['ingredients'][0]
            resp = requests.get(f"{API_BASE}/ingredients/{sugar_id}/usage")
            data = resp.json()
            
            passed = resp.status_code == 200 and isinstance(data, list)
            all_passed &= log_test("GET ingredient usage", passed,
                                  f"Recipes using sugar: {len(data)}")
        except Exception as e:
            all_passed &= log_test("GET ingredient usage", False, f"Exception: {e}")
    
    # Test recipe usage (sub-recipe lookup)
    if len(created_ids['recipes']) > 1:
        try:
            # Find the Vanilla Syrup recipe (should be used by Vanilla Latte)
            resp = requests.get(f"{API_BASE}/recipes")
            recipes = resp.json()
            syrup = next((r for r in recipes if 'Vanilla Syrup' in r.get('name', '')), None)
            
            if syrup:
                syrup_id = syrup['id']
                resp = requests.get(f"{API_BASE}/recipes/{syrup_id}/usage")
                data = resp.json()
                
                passed = resp.status_code == 200 and isinstance(data, list)
                all_passed &= log_test("GET recipe usage (sub-recipe lookup)", passed,
                                      f"Recipes using Vanilla Syrup: {len(data)}")
            else:
                all_passed &= log_test("GET recipe usage", False, "Vanilla Syrup not found")
        except Exception as e:
            all_passed &= log_test("GET recipe usage", False, f"Exception: {e}")
    
    return all_passed

def main():
    print("\n" + "="*80)
    print("REGULARS RECIPE COSTING - PHASE 2 BACKEND TEST")
    print("="*80)
    print(f"Base URL: {BASE_URL}")
    print(f"API Base: {API_BASE}")
    print("="*80)
    
    results = {}
    
    try:
        # Run all test suites
        results['health'] = test_health()
        results['ingredients_crud'] = test_ingredients_crud()
        results['packaging_crud'] = test_packaging_crud()
        results['recipes_basic_crud'] = test_recipes_basic_crud()
        results['recursive_cascade'] = test_recursive_subrecipe_cascade()
        results['cycle_detection'] = test_cycle_detection()
        results['unit_mismatch'] = test_unit_mismatch()
        results['usage_lookups'] = test_usage_lookups()
        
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
    print(f"TOTAL: {passed}/{total} test suites passed")
    print("="*80)
    
    return passed == total

if __name__ == "__main__":
    success = main()
    exit(0 if success else 1)
