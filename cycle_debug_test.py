#!/usr/bin/env python3
"""
Debug test for cycle detection to see exact response structure
"""

import requests
import json
import os
from dotenv import load_dotenv

load_dotenv()

BASE_URL = os.getenv('NEXT_PUBLIC_BASE_URL', 'https://recipe-costing-25.preview.emergentagent.com')
API_BASE = f"{BASE_URL}/api"

created_ids = {'recipes': []}

def cleanup():
    for recipe_id in created_ids['recipes']:
        try:
            requests.delete(f"{API_BASE}/recipes/{recipe_id}")
        except Exception:
            pass

try:
    # Create Recipe A
    payload = {
        "name": "Cycle Test A",
        "category": "Test",
        "yield_qty": 1,
        "yield_unit": "piece",
        "ingredients": [],
        "packaging_items": [],
        "sub_recipes": []
    }
    resp = requests.post(f"{API_BASE}/recipes", json=payload)
    recipe_a = resp.json()
    recipe_a_id = recipe_a['id']
    created_ids['recipes'].append(recipe_a_id)
    print(f"Created Recipe A: {recipe_a_id}")
    
    # Create Recipe B that references A
    payload = {
        "name": "Cycle Test B",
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
    recipe_b = resp.json()
    recipe_b_id = recipe_b['id']
    created_ids['recipes'].append(recipe_b_id)
    print(f"Created Recipe B: {recipe_b_id}")
    print(f"Recipe B computed: {json.dumps(recipe_b.get('computed', {}), indent=2)}")
    
    # Update Recipe A to reference B (creating cycle)
    payload = {
        "name": "Cycle Test A",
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
    recipe_a_updated = resp.json()
    print(f"\nUpdated Recipe A to reference B")
    print(f"Recipe A computed: {json.dumps(recipe_a_updated.get('computed', {}), indent=2)}")
    
    # Fetch all recipes to see computed values
    resp = requests.get(f"{API_BASE}/recipes")
    recipes = resp.json()
    
    print("\n" + "="*80)
    print("FETCHED RECIPES AFTER CYCLE CREATION:")
    print("="*80)
    
    for r in recipes:
        if r['id'] in [recipe_a_id, recipe_b_id]:
            print(f"\nRecipe: {r['name']} (ID: {r['id']})")
            print(f"Sub-recipes: {r.get('sub_recipes', [])}")
            computed = r.get('computed', {})
            print(f"Computed error: {computed.get('error', 'None')}")
            print(f"Subrecipe lines: {json.dumps(computed.get('subrecipe_lines', []), indent=2)}")
            
finally:
    cleanup()
    print("\nCleanup complete")
