-- Client-approved pricing, 7 Dec 2026. Applies to new quotes only: existing requests keep their locked price and split.
-- FUEL: ₦2,800 delivery + ₦1,310 per litre. TOWING: ₦22,000 including 5 km, then ₦700/km. LOCKOUT: ₦12,000.
UPDATE pricing_rules SET base_kobo = 280000, per_litre_kobo = 131000, min_kobo = 280000, updated_at = now() WHERE service_type = 'FUEL';
UPDATE pricing_rules SET base_kobo = 2200000, per_km_kobo = 70000, min_kobo = 2200000, towing_free_km = 5, updated_at = now() WHERE service_type = 'TOWING';
UPDATE pricing_rules SET base_kobo = 1200000, min_kobo = 1200000, updated_at = now() WHERE service_type = 'LOCKOUT';

-- RoadAid commission: 20% of the service fee (fuel: delivery fee only). Editable afterwards in Admin > Settings.
UPDATE commission_settings SET commission_bps = 2000, updated_at = now();
