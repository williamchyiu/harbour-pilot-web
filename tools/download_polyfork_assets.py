import urllib.request, os, json, time

UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'models', 'polyfork')
os.makedirs(OUT, exist_ok=True)

GROUPS = {
 'coast': [
  'boardwalk-deck-run-c1f678','boardwalk-railing-run-4851f1','promenade-paving-tile-5656ce',
  'promenade-shelter-788f46','seafront-lamp-post-28bada','back-to-back-promenade-8c153b',
  'pier-head-platform-63662b','sea-wall-run-91e459','rock-armour-revetment-aea1ca',
  'mooring-bollard-2d4bc9','lifebuoy-on-a-post-57421b','boat-shed-74c94f',
  'beach-cafe-kiosk-9e8f6d','promenade-bandstand-1a71b5','seafront-wayfinding-post-67fc84',
  'tide-post-11a866','net-pile-0bd489','lobster-pot-stack-d870f0',
  'fisherman-in-waders-6dc25e','slipway-ramp-1e595f','rowing-dinghy-022673',
 ],
 'city': [
  'office-tower-8d148a','cast-iron-loft-d05908','brick-tenement-5257e9',
  'brownstone-row-house-e58392','corner-shop-db18e2','street-lamp-136745',
  'park-bench-dc8b62','globe-lamp-346cb6','bus-shelter-f786b4','street-tree-0d33f3',
  'plaza-tile-23b48e','sidewalk-tile-4dfa7b','yellow-cab-8df4a0','city-bus-49fd97',
  'delivery-truck-a9537e','hot-dog-cart-115192','newsstand-6dfd65','traffic-light-b217a2',
  'fire-hydrant-b68b17','rooftop-water-tower-b38362','movie-theater-8c710a',
 ],
 'port': [
  'dock-cargo-crane-ccd97f','yard-crane-316e4a','dock-warehouse-bf0967',
  'brick-depot-warehouse-3dd642','modular-freight-container-412fd5','cargo-container-fd73bc',
  'dock-cargo-barge-69dc4b','cargo-freighter-d89fdc','old-lighthouse-48ca6c',
  'nav-beacon-1211c9','dive-marker-buoy-21beb7','loading-gantry-34460f',
  'cargo-loader-a3da44','flatbed-delivery-lorry-571458','container-snack-kiosk-7036e5',
  'market-stall-94937d','mercado-stall-6e6ba3','wooden-crate-e46521','barrel-8d63c4',
  'freight-crate-and-sack-f49cbb','drying-net-rack-93ec3b',
 ],
 'construction': [
  'tower-crane-mast-1784a3','tower-crane-top-d8d9c9','mobile-crane-671d3f',
  'site-cabin-e9ee10','steel-frame-bay-91d3b6','site-lighting-tower-674c45',
  'concrete-core-section-39af7c',
  'scaffold-bay-4e051b',
 ],
 'nature': [
  'broadleaf-oak-997c22','tall-pine-tree-ab4108','round-bush-cd2ac0',
  'large-boulder-a29b99','medium-rock-e08405','grass-tuft-a40a08','fern-plant-1559b8',
  'maple-tree-65fa12','birch-tree-181b33',
 ],
}

manifest={}
for group, ids in GROUPS.items():
    for aid in ids:
        dest=os.path.join(OUT, aid+'.glb')
        try:
            if not os.path.exists(dest) or os.path.getsize(dest)==0:
                req=urllib.request.Request(f'https://polyfork.dev/cdn/{aid}.glb',headers={'User-Agent':UA})
                data=urllib.request.urlopen(req,timeout=90).read()
                open(dest,'wb').write(data)
            else:
                data=b''
            manifest[aid]={'group':group,'file':dest,'kb':round(os.path.getsize(dest)/1024)}
            print('OK',group,aid,manifest[aid]['kb'],'KB')
        except Exception as e:
            print('ERR',group,aid,e)
        time.sleep(0.05)
json.dump(manifest,open(os.path.join(OUT,'manifest.json'),'w',encoding='utf-8'),ensure_ascii=False,indent=1)
print('TOTAL',len(manifest),'assets',sum(v['kb'] for v in manifest.values())//1024,'MB')
