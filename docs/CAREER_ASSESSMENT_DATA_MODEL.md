# Career Assessment（aicareer）数据模型

所有业务表以 `career_` 前缀命名，由模块独立迁移 `aicareer:001-create-career-tables` 创建（幂等 DDL，含索引、唯一约束与外键）。个人数据表通过 `wx_user_id` 外键关联宿主 `wx_users(id)` 并 `ON DELETE CASCADE`；职业/量表定义表全局共享。

## 1. 用户与档案

### career_profiles
| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | serial PK | |
| wx_user_id | integer UNIQUE NOT NULL | FK wx_users，CASCADE |
| age_band | varchar(20) | child / junior / senior / university / early_career / mature |
| birth_year | integer | 仅存年份 |
| education_stage / learning_work_status / region / major / occupation | varchar | 背景信息 |
| future_goals / growth_goals | text | 发展目标 |
| assessment_preferences / interested_fields | jsonb | 偏好与兴趣领域 |
| guardian_required | boolean | 未满 14 岁自动置 true |
| onboarding_completed | boolean | |
| created_at / updated_at | timestamptz | |

### career_guardian_links
监护人授权关系：`wx_user_id`, `guardian_name`, `guardian_relation`, `guardian_contact`, `consent_status(pending|granted|revoked)`, `consent_token`, `consented_at`, `revoked_at`。索引 `(wx_user_id)`。

### career_consents
授权记录：`wx_user_id`, `consent_type(privacy_policy|ai_processing|assessment|guardian|multimodal)`, `policy_version`, `granted`, `granted_at`, `revoked_at`, `metadata`。索引 `(wx_user_id, consent_type)`。

## 2. 测评定义（版本化）

### career_instruments
`id`, `slug UNIQUE`, `name`, `category`, `description`, `audience`, `theory`, `dimensions_summary`, `method(questionnaire|hybrid|ai_interview|task)`, `estimated_minutes`, `item_count`, `professional_note`, `price_type(free|member|paid|org)`, `price_cents`, `tags jsonb`, `is_featured`, `is_popular`, `status(active|disabled)`, `sort_order`, `created_by`, 时间戳。索引：status、category。

### career_instrument_versions
`instrument_id FK→instruments CASCADE`, `version`, `version_name`, `version_status(draft|review|published|deprecated|archived)`, `target_age_min/max`, `target_population`, `theory`, `author`, `source`, `licensing`, `scoring_version`, `reliability_reference`, `validity_reference`, `normative_reference`, `published_at`, 时间戳。唯一索引 `(instrument_id, version)`；状态索引。

### career_dimensions
`instrument_version_id FK CASCADE`, `code`, `name`, `description`, `color`, `sort_order`, `weight`, `metadata jsonb`（含 `interpretations.{high,medium,low}` 中文解释）。唯一 `(instrument_version_id, code)`。

### career_items
`instrument_version_id FK CASCADE`, `item_id`, `type(likert|single_choice|multiple_choice|ranking|forced_choice|scenario_judgment|open_text|image_task|audio_response|file_submission|ai_interview)`, `title`, `description`, `options jsonb`, `dimension_id FK SET NULL`, `required`, `scoring_rule jsonb`, `reverse_scoring`, `display_condition`, `branch_logic`, `time_limit`, `metadata`, `sort_order`, 时间戳。唯一 `(instrument_version_id, item_id)`；索引 `(instrument_version_id, sort_order)`。

### career_scoring_rules
`instrument_version_id FK CASCADE`, `name`, `rule_type`, `config jsonb`, `version`，用于记录计分规则版本与引用。

### career_interview_templates
`instrument_id`, `code UNIQUE`, `name`, `description`, `target_age_min/max`, `system_role`, `interview_goal`, `opening_question`, `follow_up_strategy`, `questioning_rules`, `dimension_coverage jsonb`, `evidence_rules`, `output_schema jsonb`, `max_rounds`, `token_budget`, `model_config jsonb`, `prompt_version`, `status(draft|published|archived)`。

### career_interview_questions
`template_id FK CASCADE`, `code`, `dimension_code`, `stage(icebreaker|interest|ability|values|career|verification|summary)`, `question`, `probes jsonb`, `sort_order`, `is_active`。唯一 `(template_id, code)`。

### career_rubrics
`code UNIQUE`, `name`, `description`, `dimensions jsonb`, `levels jsonb`, `version`。

### career_task_templates
`instrument_id`, `code UNIQUE`, `name`, `description`, `task_type`, `prompt`, `target_age_min/max`, `submission_types jsonb`, `rubric_id FK→rubrics SET NULL`, `status`。

## 3. 测评执行

### career_sessions
`wx_user_id`, `instrument_id`, `instrument_version_id`, `mode`, `status(created|in_progress|paused|submitted|scored|completed|cancelled)`, `progress jsonb`, `current_step`, `quality jsonb`（缺失率/直线作答等标记）, `scoring_status`, `started_at`, `submitted_at`, `completed_at`, `last_activity_at`, `retake_of_session_id`, 时间戳。索引 `(wx_user_id, created_at DESC)`、`(instrument_version_id, status)`。

### career_responses
`session_id FK CASCADE`, `item_id`, `response jsonb`, `answered_at`。唯一 `(session_id, item_id)`（幂等覆盖保存）。

### career_interviews
`session_id UNIQUE FK CASCADE`, `template_id`, `wx_user_id`, `status(not_started|active|paused|completed)`, `current_question_code`, `round_count`, `max_rounds`, `context_summary`, `started_at`, `paused_at`, `completed_at`。索引 wx_user_id。

### career_turns
`interview_id FK CASCADE`, `session_id`, `wx_user_id`, `role(system|assistant|user)`, `content`, `question_code`, `turn_index`, `prompt_version`, `model_version`, `provider`, `token_usage jsonb`, `created_at`。索引 `(interview_id, turn_index)`。

### career_evidence
`session_id FK CASCADE`, `interview_id`, `wx_user_id`, `dimension_code`, `evidence jsonb`, `counter_evidence jsonb`, `observations jsonb`, `follow_up_questions jsonb`, `evidence_coverage(insufficient|partial|sufficient)`, `limitations jsonb`, `model_version`, `prompt_version`。索引 session_id。

### career_task_submissions
`session_id FK CASCADE`, `wx_user_id`, `task_template_id`, `content jsonb`, `attachments jsonb`, `status(submitted|analyzing|analyzed|failed)`, `analysis jsonb`, `rubric_version`, `model_version`。索引 session_id。

### career_scores
`session_id FK CASCADE`, `wx_user_id`, `instrument_version_id`, `dimension_id`, `dimension_code`, `raw_score`, `normalized_score`, `display_level`, `rank`, `scoring_version`, `interpretation_key`, `quality_flags jsonb`。唯一 `(session_id, dimension_code)`（幂等计分）。

## 4. 报告与行动计划

### career_reports
`wx_user_id`, `session_id UNIQUE FK CASCADE`, `report_type`, `status(pending|running|completed|failed|cancelled)`, `version`, `summary jsonb`, `content jsonb`, `model_version`, `provider`, `prompt_version`, `algorithm_version`, `error`, `generated_at`。唯一 `session_id` 保证同一测评只有一份报告。

### career_report_versions
`report_id FK CASCADE`, `version`, `content jsonb`, `summary jsonb`, `model_version`, `prompt_version`, `created_at`。唯一 `(report_id, version)`，保存每次重新生成快照。

### career_action_plans
`wx_user_id`, `report_id FK SET NULL`, `title`, `status(active|archived)`, `start_date`。

### career_action_items
`plan_id FK CASCADE`, `horizon(7d|30d|90d|1y)`, `title`, `action_details`, `completion_criteria`, `resources jsonb`, `learning_resources jsonb`, `status(pending|in_progress|done)`, `progress`, `reflection_questions jsonb`, `due_date`, `sort_order`, `completed_at`。索引 `(plan_id, sort_order)`。

## 5. 职业库与收藏

### career_occupation_catalog
`code UNIQUE`, `name`, `category`, `industry`, `description`, `required_skills jsonb`, `work_scenarios jsonb`, `development_paths jsonb`, `education_paths jsonb`。

### career_occupation_links
`occupation_id FK CASCADE`, `dimension_code`, `dimension_type(riasec|big_five|value|ability|ai_era|adaptability)`, `weight`, `note`。唯一 `(occupation_id, dimension_type, dimension_code)`；索引 `(dimension_type, dimension_code)`。

### career_favorites
`wx_user_id FK CASCADE`, `instrument_id FK CASCADE`, `created_at`。唯一 `(wx_user_id, instrument_id)`。

## 6. 一致性与幂等

- 提交计分：`career_sessions` 使用 PostgreSQL 事务内 advisory lock + 唯一索引 `(session_id, dimension_code)`，重复提交返回已有分数。
- 报告生成：`UPDATE ... WHERE status IN ('pending','failed')` 抢占任务，唯一 `session_id` 防止重复报告；重新生成递增 `version` 并写历史版本。
- 删除：删除 wx 用户数据时按外键依赖顺序清理，量表/职业等全局定义保留。
