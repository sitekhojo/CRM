# Weekly MIS (CEO format)

Two tables (Property acquisition, SPP) in three blocks each: MTD · Last week · Next week target, plus a Raw data sheet. All figures in QIS; dropped sites never counted.

**Property acquisition columns:** Scouted · Under feasibility · LOI / Agreement · Handover · Energised (MTD: Handover and Energised as Achieved | Target, target = month plan).
**SPP columns:** IOCL (Scouted · PESO applied · PESO approved · Handover · Energised) | Non-IOCL (Scouted · Handover · Energised).
Next week target shows a blank Scouted column and Handover split into date passed (this month, not done), this week and after this week, so MTD achieved + these three = the month handover target. Weeks run Monday–Sunday; on a Monday, "Last week" is the week just ended and "Next week target" is the current week.

## Rebuild
1. Export the data (Supabase SQL, save the single value `j` as `data.json`):
   ```sql
   select json_build_object('site_overview',(select json_agg(x) from site_overview x),'network_points',(select json_agg(x) from network_points x),'stages',(select json_agg(x) from stages x),'cities',(select json_agg(x) from cities x),'team_members',(select json_agg(x) from team_members x),'history',(select json_agg(json_build_object('site_id',site_id,'from',from_stage_id,'to',to_stage_id,'at',changed_at)) from site_stage_history where changed_at > now() - interval '120 days'))::text j
   ```
2. Bundle and run from the repo root:
   ```bash
   npx esbuild scripts/weekly-mis/build.mjs --bundle --platform=node --format=esm --outfile=scripts/weekly-mis/.out.mjs --loader:.js=jsx --jsx=automatic --define:import.meta.env.VITE_SUPABASE_URL='"http://x"' --define:import.meta.env.VITE_SUPABASE_ANON_KEY='"x"' --external:exceljs --external:jszip
   node scripts/weekly-mis/.out.mjs data.json "Weekly MIS.xlsx"
   ```


## CEO benchmark (from 21 Dec 2026)
Rows are the CEO's five cities (Delhi, Gurugram, Noida, Mumbai, Pune). MTD shows the CEO's December target, then Scouted, Under feasibility, LOI / Agreement, Handover (coloured against the target) and Energised. No internal plan targets are shown. The CEO's target per city is split between SPP and property acquisition by his own Dec-26 SPP / PA pipeline (`CEO_TGT` in build.mjs): Pune 6/26, Delhi 161/66, Gurugram 4/24, Noida 2/9, Mumbai 55/17 (total 228 SPP + 142 PA = 370).

Bangalore, Hyderabad and Chennai were added later (same day). Their target is the December exit (Bangalore 157, Hyderabad 132, Chennai 0) split 50:50 between SPP and PA, less QIS handed over before 1 Dec and not yet energised: Bangalore PA 79 − 57 = 22, SPP 78 − 0 = 78; Hyderabad PA 66 − 30 = 36, SPP 66 − 25 = 41; Chennai 0. These are fixed numbers in `CEO_TGT`.
Chennai row removed on request (21 Dec 2026).
Five-city targets changed to a 50:50 SPP / PA split (odd QIS to PA): Pune 16/16, Delhi 113/114, Gurugram 14/14, Noida 5/6, Mumbai 36/36 (21 Dec 2026).
