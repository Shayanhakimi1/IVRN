-- The service list must match the legacy DateReg / MedServiceReg dropdown exactly
-- (same eight names, same order). Retired definitions stay for rows that already use them.
UPDATE modality_definitions SET label_fa = 'اولتراسوند تراپی', sort_order = 10 WHERE organization_id IS NULL AND modality_code = 'therapeutic_ultrasound';--> statement-breakpoint
UPDATE modality_definitions SET label_fa = 'تحریک الکتریکی عضله', sort_order = 20 WHERE organization_id IS NULL AND modality_code = 'nmes_tens';--> statement-breakpoint
UPDATE modality_definitions SET label_fa = 'لیزر تراپی', sort_order = 30 WHERE organization_id IS NULL AND modality_code = 'laser';--> statement-breakpoint
UPDATE modality_definitions SET label_fa = 'شاک ویو تراپی', sort_order = 40 WHERE organization_id IS NULL AND modality_code = 'shockwave';--> statement-breakpoint
UPDATE modality_definitions SET label_fa = 'آب درمانی', sort_order = 50 WHERE organization_id IS NULL AND modality_code = 'hydrotherapy';--> statement-breakpoint
UPDATE modality_definitions SET label_fa = 'مگنت تراپی', sort_order = 80 WHERE organization_id IS NULL AND modality_code = 'pemf_magnetic';--> statement-breakpoint
UPDATE modality_definitions SET status = 'retired' WHERE organization_id IS NULL AND modality_code IN ('therapeutic_exercise', 'other');--> statement-breakpoint
INSERT INTO modality_definitions (organization_id, modality_code, version, label_fa, sort_order, parameter_schema) VALUES
(NULL, 'endurance_exercise', 1, 'تمرینات استقامتی', 60, '[
  {"key":"sets","labelFa":"ست","type":"number","min":1,"max":20,"step":1},
  {"key":"repetitions","labelFa":"تکرار","type":"number","min":1,"max":200,"step":1}
]'::jsonb),
(NULL, 'neuromuscular_exercise', 1, 'تمرینات عصب- عضله(تعادلی)', 70, '[
  {"key":"sets","labelFa":"ست","type":"number","min":1,"max":20,"step":1},
  {"key":"repetitions","labelFa":"تکرار","type":"number","min":1,"max":200,"step":1}
]'::jsonb)
ON CONFLICT ON CONSTRAINT modality_definitions_code_uq DO NOTHING;
