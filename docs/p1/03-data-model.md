<div dir="rtl">

# ۳. مدل داده (ERD و فرهنگ داده)

> وضعیت: **پیش‌نویس برای تأیید** · مرحله P1 · ۲۶ مهر ۱۴۰۵
> مبنا: سند مطالبات ۸.۱ تا ۸.۴، به‌اضافه نیازهای منطق قبلی (`01-legacy-logic.md`)
> موارد افزوده به جداول سند با ⊕ علامت خورده‌اند.

## ۳.۱ قراردادهای عمومی

- **شناسه:** `uuid` با مقدار پیش‌فرض `uuidv7()` در PostgreSQL 18. این شناسه بر اساس زمان مرتب است و برای ایندکس مناسب‌تر از UUID تصادفی است.
- **جداول سازمانی** ستون `organization_id uuid NOT NULL` و قید `UNIQUE (organization_id, id)` دارند. فرزندان با **composite FK** به `(organization_id, <parent>_id)` ارجاع می‌دهند (سند ۸.۲).
- **ستون‌های ردیابی** در همه جداول: `created_at timestamptz DEFAULT now()`، `created_by uuid`، `updated_at` و `updated_by`.
- **زمان:** همه زمان‌ها `timestamptz`. تاریخ‌های بدون ساعت (مثل تاریخ تولد و تاریخ شروع دوره) از نوع `date` هستند.
- **کدها:** مقادیر انتخابی به‌صورت کد انگلیسی پایدار (`text` با CHECK یا جدول کاتالوگ) ذخیره می‌شوند. برچسب فارسی در لایه نمایش یا کاتالوگ نسخه‌دار است (سند ۷.۲).
- **حذف:** رکورد بالینی حذف فیزیکی نمی‌شود. از `archived_at`، وضعیت `cancelled` یا `superseded_at` استفاده می‌شود (سند ۸.۲).
- **واحدها:** وزن `kg`، محیط عضله `cm` و زاویه `deg`. هر مقدار عددی همراه `unit_code` ذخیره می‌شود.

## ۳.۲ نمودار رابطه موجودیت‌ها

```mermaid
erDiagram
  organizations ||--o{ facilities : has
  organizations ||--o{ memberships : has
  users ||--o{ memberships : has
  memberships ||--o{ membership_facilities : scopes
  facilities ||--o{ membership_facilities : ""
  users ||--o| clinician_profiles : has
  users ||--o{ sessions_auth : has

  organizations ||--o{ owners : has
  organizations ||--o{ patients : has
  patients ||--o{ patient_owners : ""
  owners ||--o{ patient_owners : ""
  patients ||--o{ rehabilitation_episodes : has
  facilities ||--o{ rehabilitation_episodes : at

  assessment_templates ||--o{ assessment_template_versions : versions
  assessment_template_versions ||--o{ assessment_fields : defines
  clinical_measure_definitions ||--o{ assessment_fields : "measured by"

  rehabilitation_episodes ||--o{ assessments : has
  assessment_template_versions ||--o{ assessments : "uses exact version"
  assessments ||--o{ assessment_answers : has
  assessment_fields ||--o{ assessment_answers : answers
  clinical_measurements |o--o{ assessment_answers : "value ref"

  rehabilitation_episodes ||--o{ treatment_sessions : has
  users ||--o{ treatment_sessions : therapist
  treatment_sessions ||--o{ session_modalities : has
  modality_definitions ||--o{ session_modalities : ""

  rehabilitation_episodes ||--o{ clinical_measurements : has
  assessments |o--o{ clinical_measurements : "from"
  treatment_sessions |o--o{ clinical_measurements : "from"
  clinical_measure_definitions ||--o{ clinical_measurements : ""

  rehabilitation_episodes ||--o{ clinical_goals : has
  clinical_measure_definitions ||--o{ clinical_goals : ""
  rehabilitation_episodes ||--o{ home_exercise_prescriptions : has

  organizations ||--o{ files : owns
  organizations ||--o{ audit_logs : ""
```

## ۳.۳ هویت، سازمان و دسترسی

### `organizations`

| ستون | نوع | قید / توضیح |
|---|---|---|
| `id` | uuid | PK |
| `kind` ⊕ | text | `clinic` / `solo` (درمانگر مستقل، D-16) |
| `name` | text | NOT NULL |
| `status` | text | `active` / `inactive` |
| `approval_status` ⊕ | text | `pending` / `approved` / `rejected` / `suspended`. جایگزین `RegConfirm` |
| `approved_at`، `approved_by` ⊕ | timestamptz، uuid | تأیید مدیر پلتفرم |
| `timezone` | text | پیش‌فرض `Asia/Tehran` |
| `province`، `city`، `address`، `phone`، `website`، `social_url`، `founder_name` ⊕ | text | از فرم ثبت مرکز قبلی |
| `founded_on` ⊕ | date | تاریخ تأسیس |
| `license_status` ⊕ | text | `establishment` / `partner` / `technical_director` / `none` |
| `activity_areas` ⊕ | text[] | زیرمجموعه `pets` / `large_animals` / `wildlife` / `other` |
| `logo_file_id` ⊕ | uuid NULL | FK به `files` |
| `public_message` ⊕ | text | «پیام مرکز» |
| `settings` ⊕ | jsonb | مثلاً `{"slot_minutes":30}`. فقط تنظیمات غیرگزارشی. |

### `facilities` (شعبه)

`id`، `organization_id`، `code`، `name`، `status`، `city`، `address`، `phone`
قیدها: `UNIQUE (organization_id, code)` و `UNIQUE (organization_id, id)`. هر سازمان هنگام ساخت یک شعبه پیش‌فرض (`main`) می‌گیرد.

### `users`

| ستون | نوع | قید / توضیح |
|---|---|---|
| `id` | uuid | PK |
| `username` | citext | UNIQUE |
| `email` | citext NULL | UNIQUE (nulls distinct) |
| `mobile` | text | |
| `full_name` | text | NOT NULL |
| `password_hash` | text NULL | argon2id. برای کاربر منتقل‌شده تا زمان بازنشانی NULL است. |
| `must_reset_password` | boolean | پیش‌فرض false |
| `status` | text | `active` / `disabled` |
| `is_platform_admin` | boolean | پیش‌فرض false. دسترسی بالینی ایجاد **نمی‌کند** (سند ۴). |
| `last_login_at` | timestamptz | |

### `clinician_profiles` ⊕

`user_id` (PK و FK)، `national_id` (دسترسی محدود)، `vet_council_number`، `birth_date`، `degree_code`، `employment_type_code` (`resident` / `non_resident` / `mobile` / `other`)، `work_mobile`، `experience_text`، `activity_areas text[]`، `training_courses text`، `onboarding_step text`

### `memberships`

| ستون | نوع | قید / توضیح |
|---|---|---|
| `id` | uuid | PK |
| `organization_id` | uuid | FK |
| `user_id` | uuid | FK |
| `role_code` | text | `org_admin` / `branch_manager` / `clinician` / `assistant` / `reception` / `researcher` |
| `status` | text | `pending` / `active` / `disabled`. عضویت غیرفعال **فوراً** دسترسی را قطع می‌کند (سند ۸.۱). |
| `requested_at`، `decided_at`، `decided_by` ⊕ | | گردش تأیید عضویت درمانگر توسط مدیر مرکز |

قید: `UNIQUE (organization_id, user_id)`

### `membership_facilities` ⊕

`membership_id`، `facility_id` با PK مرکب. نبود ردیف یعنی دسترسی به همه شعبه‌های سازمان. اینکه پیش‌فرض این باشد یا نه به تصمیم D-09 بستگی دارد.

### `auth_sessions` ⊕ (در ERD با نام `sessions_auth`)

`id`، `user_id`، `token_hash bytea UNIQUE`، `active_organization_id NULL`، `created_at`، `last_seen_at`، `expires_at`، `revoked_at`، `ip inet`، `user_agent`

### `password_reset_tokens` ⊕ و `login_attempts` ⊕

توکن‌های یک‌بارمصرف (فقط هش آن‌ها ذخیره می‌شود) و شمارش تلاش ورود برای محدودسازی نرخ.

## ۳.۴ هسته بالینی

### `owners`

`id`، `organization_id`، `full_name`*، `mobile`*، `phone`، `address`، `contact_preferences jsonb`، `notes`، `archived_at`
ایندکس: `(organization_id, mobile)` برای جست‌وجوی تکراری. فیلد «تحصیلات» قبلی منتقل نمی‌شود (D-19).

### `patients`

| ستون | نوع | قید / توضیح |
|---|---|---|
| `id`، `organization_id` | uuid | |
| `local_patient_code` | text | `UNIQUE (organization_id, local_patient_code)`. به‌صورت خودکار و ترتیبی برای هر سازمان ساخته می‌شود. |
| `name` | text | NOT NULL |
| `species_code` | text | NOT NULL. `dog` / `cat` / `other` و قابل گسترش (D-14) |
| `species_other` ⊕ | text NULL | اجباری فقط وقتی گونه `other` است (CHECK) |
| `breed` | text NULL | |
| `sex_code` | text | `male` / `female` / `unknown` |
| `neuter_status` ⊕ | text | `intact` / `neutered` / `unknown`. جدا از جنسیت (سند ۶.۱) |
| `birth_date` | date NULL | |
| `birth_date_precision` ⊕ | text | `exact` / `estimated` / `unknown`. تاریخ جعلی ساخته نمی‌شود. |
| `estimated_age_months` ⊕ | int NULL | وقتی تاریخ تولد نامعلوم است |
| `archived_at` | timestamptz NULL | |

### `patient_owners`

`organization_id`، `patient_id`، `owner_id`، `relation_code`، `is_primary`
قیدها: `PK (patient_id, owner_id)`، دو composite FK، و ایندکس یکتای جزئی `(patient_id) WHERE is_primary` که فقط یک صاحب اصلی مجاز می‌کند.

### `rehabilitation_episodes`

| ستون | نوع | قید / توضیح |
|---|---|---|
| `id`، `organization_id`، `patient_id`، `facility_id` | uuid | composite FK |
| `primary_track` | text | `neurology` / `orthopedics` / `weight_management` / `combined` |
| `diagnosis_text` | text | NOT NULL. ثبت‌شده توسط دامپزشک |
| `diagnosis_code` | text NULL | در صورت تعریف کدگذاری (D-11) |
| `referral_source` ⊕ | text NULL | `surgery_ward` / `surgery_clinic` / `internal_medicine` / `other` |
| `start_date` | date | NOT NULL |
| `onset_date`، `surgery_date` | date NULL | |
| `surgery_description`، `history_text`، `findings_text` ⊕ | text | از بخش «اطلاعات جراحی» فرم قبلی |
| `comorbidities` | jsonb | فهرست کد به‌همراه متن |
| `medications` | text | بدون توصیه دارویی خودکار |
| `precautions` ⊕ | text | موارد احتیاط و منع درمان (سند ۶.۵) |
| `status` | text | `active` / `paused` / `discharged` |
| `end_date`، `discharge_reason` | | `CHECK (end_date IS NULL OR end_date >= start_date)` |
| `responsible_clinician_id` ⊕ | uuid | درمانگر مسئول. در فهرست کیس‌های قبلی نمایش داده می‌شد. |

## ۳.۵ معیارها و فرم‌ساز

### `clinical_measure_definitions`

`id`، `organization_id NULL` (NULL یعنی سراسری)، `measure_code`، `scale_version int`، `label_fa`، `data_type` (`numeric` / `ordinal` / `code`)، `unit_code`، `min`، `max`، `decimals`، `options jsonb` (برای مقیاس‌های ترتیبی: `[{code, value, label_fa, definition_fa}]`)، `direction_of_betterment` (`higher` / `lower` / `target` / `none`)، `is_internal_scale boolean` ⊕، `source_reference` ⊕، `status` (`draft` / `published` / `retired`)

- قید: `UNIQUE NULLS NOT DISTINCT (organization_id, measure_code, scale_version)`
- بعد از `published` تغییرناپذیر است. این قاعده با trigger کنترل می‌شود.
- داده اولیه: مقیاس‌های `CaseControl` قبلی با `is_internal_scale = true` (بخش ۱.۶ سند منطق قبلی)، به‌اضافه `body_weight` (kg)، `bcs` (۱ تا ۹)، `mcs` (۰ تا ۳)، `joint_rom_flexion` و `joint_rom_extension` (deg) و `muscle_circumference` (cm).

### `assessment_templates`، `assessment_template_versions` و `assessment_fields`

مطابق جدول ۸.۱ سند:

- `assessment_template_versions.schema_snapshot_jsonb` هنگام **Publish** از `assessment_fields` نرمال‌شده ساخته می‌شود و immutable است. قید `UNIQUE (template_id, version_number)` دارد.
- `assessment_fields`: `field_key`، `section_key`، `display_order`، `data_type`، `label_fa`، `help_text_fa`، `required_rule jsonb`، `unit_code`، `options jsonb`، `validation jsonb`، `visibility_rule jsonb`، `measure_definition_id NULL`، `repeat_per` ⊕ (`none` / `limb` / `gait_context`)، `config_jsonb`. قید `UNIQUE (template_version_id, field_key)` دارد.
- ⊕ `repeat_per` نیاز سند ۶.۲ («برای هر اندام جداگانه») و مقیاس‌های قبلی (Stance / Walk / Trot) را پوشش می‌دهد، بدون اینکه برای هر اندام فیلد جدا تعریف شود.
- `visibility_rule` و `required_rule` یک **زبان شرط محدود** (JSON) دارند، مثل `{"field":"species","op":"in","value":["dog"]}`. هیچ کد اجرایی ندارند (سند ۷.۴).

### `assessments`

`id`، `organization_id`، `patient_id`، `episode_id`، `facility_id`، `template_version_id`، `kind` (`initial` / `progress` / `discharge` / `session_short`)، `session_id NULL` ⊕، `status` (`draft` / `finalized`)، `assessed_at`، `assessed_by`، `finalized_at`، `finalized_by`

- `CHECK (status <> 'finalized' OR finalized_at IS NOT NULL)`
- همه ارجاع‌ها با composite FK به همان سازمان محدودند.

### `assessment_answers`

`id`، `assessment_id`، `field_id`، `instance_key` ⊕ (مثلاً `LF` یا `walk`، و پیش‌فرض `''`)، `clinical_measurement_id NULL`، `value_numeric`، `value_text`، `value_boolean`، `value_option_code`، `value_date` ⊕، `value_jsonb`، `missing_reason` (`not_assessable` / `not_assessed` / `not_available`)، `amendment_id NULL` ⊕، `superseded_at NULL` ⊕

- یکتایی پاسخ جاری: `UNIQUE (assessment_id, field_id, instance_key) WHERE superseded_at IS NULL`
- قاعده منبع حقیقت (سند ۸.۳): `CHECK` تضمین می‌کند **دقیقاً یکی** از این سه حالت برقرار باشد: مرجع اندازه‌گیری، یک مقدار typed، یا `missing_reason`.

### `assessment_amendments` ⊕

`id`، `assessment_id`، `reason` (NOT NULL)، `amended_by`، `amended_at`. اصلاح بعد از نهایی‌سازی پاسخ قبلی را با `superseded_at` کنار می‌گذارد و پاسخ جدید را با `amendment_id` ثبت می‌کند. سابقه اولیه حذف نمی‌شود (سند ۵.۲).

### `clinical_measurements`

`id`، `organization_id`، `patient_id`، `episode_id`، `assessment_id NULL`، `session_id NULL`، `measure_definition_id`، `value_numeric`، `value_code`، `unit_code`، `side_code`، `limb_code` (`LF` / `RF` / `LH` / `RH`)، `context_code` ⊕ (مثلاً `stance` / `walk` / `trot`)، `method_code`، `measured_at`، `measured_by`، `superseded_at` ⊕

- `CHECK (num_nonnulls(assessment_id, session_id) = 1)` (سند ۸.۱)
- `CHECK (value_numeric IS NULL OR unit_code IS NOT NULL)`
- ایندکس: `(organization_id, patient_id, measure_definition_id, measured_at)` (سند ۸.۴)

## ۳.۶ جلسه، مدالیته، تمرین و هدف

### `treatment_sessions`

| ستون | نوع | قید / توضیح |
|---|---|---|
| `id`، `organization_id`، `patient_id`، `episode_id`، `facility_id` | uuid | composite FK |
| `therapist_id` | uuid | FK `users` و باید عضو فعال همان سازمان باشد (بررسی در سرویس) |
| `scheduled_start`، `scheduled_end` | timestamptz | `CHECK (scheduled_end > scheduled_start)` |
| `started_at`، `ended_at` | timestamptz NULL | |
| `status` | text | `scheduled` / `completed` / `cancelled` / `no_show` / `legacy_unknown` ⊕ |
| `cancel_reason` | text | اجباری برای `cancelled` و `no_show` (CHECK) |
| `overlap_override_reason` ⊕ | text NULL | جایگزین تیک «تداخل مورد تأیید است» در نسخه قبلی |
| `pre_session_notes`، `tolerance_code`، `response_notes`، `adverse_event`، `next_plan` | | سند ۶.۵ |
| `progress_rating` ⊕ | text NULL | `excellent` / `good` / `stable` / `poor` («ارزیابی پیشرفت» نسخه قبلی). نیاز به تعریف بالینی دارد. |
| `needs_comprehensive_assessment` | boolean | |
| `finalized_at`، `finalized_by` | | |

**قید تداخل** (به ماژول `btree_gist` نیاز دارد):

```sql
EXCLUDE USING gist (
  therapist_id WITH =,
  tstzrange(scheduled_start, scheduled_end, '[)') WITH &&
) WHERE (status IN ('scheduled','completed') AND overlap_override_reason IS NULL)
```

بازه به‌صورت `[)` تعریف شده است. یعنی نوبت ۱۰:۰۰ تا ۱۰:۳۰ با نوبت ۱۰:۳۰ تا ۱۱:۰۰ **تداخل ندارد**. نسخه قبلی این دو را تداخل حساب می‌کرد.

### `modality_definitions` ⊕

`id`، `organization_id NULL`، `modality_code`، `version`، `label_fa`، `parameter_schema jsonb` (کلید، واحد، min و max هر پارامتر)، `status`. قید: `UNIQUE NULLS NOT DISTINCT (organization_id, modality_code, version)`. داده اولیه همان ۸ مدالیته نسخه قبلی است (بخش ۱.۴ سند منطق).

### `session_modalities`

`id`، `organization_id`، `session_id`، `modality_definition_id`، `region_code`، `side_code`، `prescribed_parameters jsonb`، `performed_parameters jsonb`، `response_code`، `notes`. پارامترها در سرویس با `parameter_schema` نسخه مربوط اعتبارسنجی می‌شوند.

### `home_exercise_prescriptions` ⊕

`id`، `organization_id`، `episode_id`، `session_id NULL`، `exercise_name`، `instructions`، `sets`، `repetitions`، `duration_minutes`، `times_per_day`، `start_date`، `end_date`، `status` (`active` / `stopped`)، `stopped_reason`

### `clinical_goals` و `clinical_goal_revisions` ⊕

مطابق سند: `episode_id`، `measure_definition_id`، `side_code`، `limb_code`، `baseline_value`، `target_value`، `target_unit`، `direction`، `due_date`، `status` (`open` / `achieved` / `not_achieved` / `cancelled`)، `outcome_value`. هر تغییر هدف با دلیل در `clinical_goal_revisions` ثبت می‌شود.

## ۳.۷ فایل، ممیزی و عملیات

### `files`

`id`، `organization_id NULL` ⊕، `owner_user_id NULL` ⊕، `purpose` ⊕ (`clinician_license` / `org_logo` / `case_document` / `export`)، `document_type_code`، `patient_id NULL`، `episode_id NULL`، `object_key`، `original_name`، `mime_type`، `size_bytes`، `checksum_sha256`، `uploaded_by`، `created_at`، `deleted_at`

`CHECK`: مدارک درمانگر (`clinician_license`) به کاربر تعلق دارند و `owner_user_id` لازم دارند. بقیه فایل‌ها `organization_id` لازم دارند.

### `audit_logs`

مطابق سند: `id`، `organization_id NULL`، `actor_user_id`، `action`، `entity_type`، `entity_id`، `occurred_at`، `outcome`، `reason`، `request_id` ⊕، `ip` ⊕، `metadata_redacted jsonb`
مجوز نقش برنامه روی این جدول فقط `INSERT` و `SELECT` است (append-only).

### `exports` ⊕

`id`، `organization_id`، `requested_by`، `kind` (`episode_summary_pdf` / `measures_csv` / `research_xlsx` / ...)، `params jsonb`، `status`، `file_id`، `created_at`، `completed_at`

### `legacy_id_map` ⊕ (فقط مهاجرت)

`legacy_db`، `legacy_table`، `legacy_id`، `new_table`، `new_id`، `migrated_at`. سند ۱۲.۱ نگاشت بین شناسه قدیم و جدید را لازم می‌داند.

## ۳.۸ ایندکس‌ها

علاوه بر ایندکس‌های بخش ۸.۴ سند:

- `owners (organization_id, mobile)` و `patients (organization_id, lower(name), species_code)` برای جست‌وجوی تکراری
- `treatment_sessions (organization_id, therapist_id, scheduled_start)` برای تقویم درمانگر
- `memberships (user_id) WHERE status = 'active'`
- `auth_sessions (user_id) WHERE revoked_at IS NULL`
- روی JSONB به‌صورت پیش‌فرض ایندکس GIN ساخته نمی‌شود (سند ۸.۴)

</div>
