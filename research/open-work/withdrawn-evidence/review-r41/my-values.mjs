export const myValues = {
  schema: "withdrawn-evidence-values/1",
  test_only: true,
  curator_id: "TEST-ONLY-CURATOR",
  decided_at: "2026-12-15T10:15:00.000Z",
  case_source_policy: { mode: "constructed_only", max_constructed_share: 1 },
  min_stratum_counts: { multi_hop: 0, independent_support: 0, citation_only: 0 },
  exclusion_bound: { enforce_inconclusive: false, max_exclusion_share: null },
  missed_recheck_bar: { formula: "count", max: 99 },
  false_recheck_bar: { formula: "count", max: 99 },
  coverage_bar: { formula: "scored_over_total_targets", min: 0 },
  baseline_bar: { enabled: false, metric: null, min_margin: null, strict: null },
  roles: {
    suggester_family: "meta", builder_family: "mistral", manifest_builder_family: "anthropic",
    key_author_family: "openai", m1_reviewer_family: "google", m2_runner_family: "zhipu",
    m2_reviewer_family: "xai", allow_openai_key_author: true, require_distinct_m1_m2_reviewers: true,
  },
  deadlines: {
    m1_freeze_deadline: "2026-12-16T00:00:00.000Z", m2_run_deadline: "2026-12-17T00:00:00.000Z",
    m2_rerun_deadline: "2026-12-22T00:00:00.000Z", m2_final_review_deadline: "2026-12-24T00:00:00.000Z",
  },
  m2_crediting: { verifier_id: "TEST-we-1", fail_recording_mode: "advance_tested", reviews_required: 1 },
};
