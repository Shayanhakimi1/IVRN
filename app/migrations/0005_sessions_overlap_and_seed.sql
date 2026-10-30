-- A therapist cannot have two overlapping active sessions (docs/p1/03-data-model.md §3.6).
-- '[)' ranges: 10:00–10:30 and 10:30–11:00 do NOT overlap (the legacy app counted them as overlapping).
-- A session booked with an explicit, audited override reason is exempt.
ALTER TABLE treatment_sessions
  ADD CONSTRAINT treatment_sessions_no_overlap
  EXCLUDE USING gist (
    therapist_id WITH =,
    tstzrange(scheduled_start, scheduled_end, '[)') WITH &&
  ) WHERE (status IN ('scheduled', 'completed') AND overlap_override_reason IS NULL);
--> statement-breakpoint

-- System modality catalog: the eight services of the legacy app (docs/p1/01-legacy-logic.md §1.4).
-- Parameter ranges are deliberately wide and PROVISIONAL until clinically reviewed (open decision D-22).
INSERT INTO modality_definitions (organization_id, modality_code, version, label_fa, sort_order, parameter_schema) VALUES
(NULL, 'therapeutic_ultrasound', 1, 'اولتراسوند تراپی', 10, '[
  {"key":"frequency_mhz","labelFa":"فرکانس","unit":"MHz","type":"option","options":[{"value":"1","labelFa":"۱ مگاهرتز"},{"value":"3","labelFa":"۳ مگاهرتز"}]},
  {"key":"intensity_w_cm2","labelFa":"شدت","unit":"W/cm²","type":"number","min":0.1,"max":3,"step":0.1},
  {"key":"duty_cycle_pct","labelFa":"دیوتی سایکل","unit":"%","type":"number","min":10,"max":100,"step":5},
  {"key":"duration_min","labelFa":"مدت","unit":"دقیقه","type":"number","min":1,"max":30,"step":1}
]'::jsonb),
(NULL, 'nmes_tens', 1, 'تحریک الکتریکی عضله (NMES / TENS)', 20, '[
  {"key":"mode","labelFa":"نوع","type":"option","options":[{"value":"nmes","labelFa":"NMES"},{"value":"tens","labelFa":"TENS"}]},
  {"key":"frequency_hz","labelFa":"فرکانس","unit":"Hz","type":"number","min":1,"max":200,"step":1},
  {"key":"pulse_width_us","labelFa":"پهنای پالس","unit":"µs","type":"number","min":20,"max":500,"step":10},
  {"key":"intensity_ma","labelFa":"شدت","unit":"mA","type":"number","min":0,"max":100,"step":1},
  {"key":"duration_min","labelFa":"مدت","unit":"دقیقه","type":"number","min":1,"max":60,"step":1}
]'::jsonb),
(NULL, 'laser', 1, 'لیزر تراپی', 30, '[
  {"key":"wavelength_nm","labelFa":"طول موج","unit":"nm","type":"number","min":600,"max":1100,"step":1},
  {"key":"power_mw","labelFa":"توان","unit":"mW","type":"number","min":1,"max":30000,"step":1},
  {"key":"dose_j_cm2","labelFa":"دوز","unit":"J/cm²","type":"number","min":0.1,"max":50,"step":0.1},
  {"key":"duration_min","labelFa":"مدت","unit":"دقیقه","type":"number","min":1,"max":30,"step":1}
]'::jsonb),
(NULL, 'shockwave', 1, 'شاک ویو تراپی', 40, '[
  {"key":"pulses","labelFa":"تعداد پالس","type":"number","min":50,"max":5000,"step":50},
  {"key":"energy_mj_mm2","labelFa":"چگالی انرژی","unit":"mJ/mm²","type":"number","min":0.01,"max":0.6,"step":0.01},
  {"key":"frequency_hz","labelFa":"فرکانس","unit":"Hz","type":"number","min":1,"max":20,"step":1}
]'::jsonb),
(NULL, 'hydrotherapy', 1, 'آب درمانی', 50, '[
  {"key":"kind","labelFa":"نوع","type":"option","options":[{"value":"underwater_treadmill","labelFa":"تردمیل زیر آب"},{"value":"swimming","labelFa":"شنا / استخر"}]},
  {"key":"water_level","labelFa":"سطح آب","type":"option","options":[{"value":"carpus_tarsus","labelFa":"تا مچ"},{"value":"elbow_stifle","labelFa":"تا آرنج / زانو"},{"value":"shoulder_hip","labelFa":"تا شانه / لگن"}]},
  {"key":"speed_kmh","labelFa":"سرعت","unit":"km/h","type":"number","min":0.1,"max":8,"step":0.1},
  {"key":"water_temp_c","labelFa":"دمای آب","unit":"°C","type":"number","min":20,"max":36,"step":0.5},
  {"key":"duration_min","labelFa":"مدت","unit":"دقیقه","type":"number","min":1,"max":60,"step":1}
]'::jsonb),
(NULL, 'therapeutic_exercise', 1, 'تمرین درمانی', 60, '[
  {"key":"subtype","labelFa":"نوع","type":"option","options":[{"value":"endurance","labelFa":"استقامتی"},{"value":"neuromuscular_balance","labelFa":"عصب-عضله (تعادلی)"},{"value":"strength","labelFa":"قدرتی"},{"value":"rom","labelFa":"دامنه حرکتی"}]},
  {"key":"sets","labelFa":"ست","type":"number","min":1,"max":20,"step":1},
  {"key":"repetitions","labelFa":"تکرار","type":"number","min":1,"max":200,"step":1},
  {"key":"duration_min","labelFa":"مدت","unit":"دقیقه","type":"number","min":1,"max":90,"step":1}
]'::jsonb),
(NULL, 'pemf_magnetic', 1, 'مگنت تراپی (PEMF)', 70, '[
  {"key":"frequency_hz","labelFa":"فرکانس","unit":"Hz","type":"number","min":1,"max":100,"step":1},
  {"key":"intensity_gauss","labelFa":"شدت","unit":"Gauss","type":"number","min":1,"max":1000,"step":1},
  {"key":"duration_min","labelFa":"مدت","unit":"دقیقه","type":"number","min":1,"max":60,"step":1}
]'::jsonb),
(NULL, 'other', 1, 'سایر', 900, '[
  {"key":"duration_min","labelFa":"مدت","unit":"دقیقه","type":"number","min":1,"max":120,"step":1}
]'::jsonb);
