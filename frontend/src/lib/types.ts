export type Role = "ADMIN" | "ANALYST" | "VIEWER";
export type Metal = "Fe" | "Cu" | "Zn" | "Pb" | "Cd" | "As";
export type RiskCategory = "low" | "moderate" | "elevated" | "insufficient";

export interface User { id: string; email: string; username: string; role: Role; is_active: boolean; created_at: string; last_login_at: string | null }

export interface Analysis {
  id: string; site_id: string; measured_at: string; source_name: string; source_type: string; source_reference: string | null;
  ph: number | null; fe_mg_kg: number | null; cu_mg_kg: number | null; zn_mg_kg: number | null; pb_mg_kg: number | null;
  cd_mg_kg: number | null; as_mg_kg: number | null; sulfide_sulfur_pct: number | null; moisture_pct: number | null;
  as_speciation: string | null; as_labile_fraction: number | null; concentration_rsd_pct: number | null;
  data_confidence: string; verification_status: string; is_synthetic: boolean; notes: string | null;
  total_metals_mg_kg: number | null; metals_measured: number; created_at: string;
}

export interface Site {
  id: string; name: string; region: string; city: string | null; latitude: number | null; longitude: number | null;
  coordinate_source: string | null; waste_type: string; mass_t: number; description: string | null; mineralogy: string[];
  sulfides_present: "yes" | "no" | "unknown"; is_synthetic: boolean; is_published: boolean; created_by: string | null;
  author: string | null; created_at: string; updated_at: string; latest_analysis: Analysis | null; analyses_count: number;
  risk_category: RiskCategory; risk_label: string; can_edit: boolean;
}
export interface SiteList { items: Site[]; total: number; regions: string[]; waste_types: string[] }

export interface RiskRow {
  metal: Metal; concentration_mg_kg: number | null; reference_mg_kg: number; reference_source: string; reference_date: string;
  ratio: number | null; igeo: number | null; category: RiskCategory; category_label: string; regulatory_note: string | null;
  regulatory: { name: string; value_mg_kg: number; source: string; effective_date: string; ratio: number | null; exceeded: boolean | null }[];
}
export interface Risk { metals: RiskRow[]; overall_category: RiskCategory; overall_label: string; drivers: string[]; missing_metals: string[]; methodology: string; disclaimer: string }

export interface SimulationSummary {
  id: string; title: string; site_id: string; site_name: string; region: string; author: string; model_version: string;
  duration_days: number; suitability: string; suitability_label: string; confidence: string; confidence_label: string;
  arsenic_risk: string; arsenic_label: string; is_synthetic: boolean; is_published: boolean; created_at: string; can_edit: boolean;
}

export interface SimulationList { items: SimulationSummary[]; total: number }

export interface Case {
  initial_kg: number; residual_kg: number; dissolved_kg: number; recovered_kg: number; unaccounted_kg: number;
  mobilized_kg: number; mobilized_fraction: number; immobilized_in_residual_kg: number | null;
}
export type Bound = "low" | "mid" | "high";
export interface Scenario {
  key: string; name: string; recovery_defined: boolean; immobilization_defined: boolean;
  metals: Partial<Record<Metal, { initial_kg: number; mobilization_modelled: boolean; note: string | null; cases: Partial<Record<Bound, Case>> & { low: Case; high: Case } }>>;
  totals: Record<"low" | "high", Record<string, number | null>>;
  secondary_risk: { level: string; label: string; reasons: string[] };
  data_needed: string[];
}

export interface SimulationOutput {
  model_version: string; is_synthetic: boolean; illustrative: boolean; dry_mass_t: number;
  measured: { concentrations_mg_kg: Record<Metal, number | null>; ph: number | null; sulfide_sulfur_pct: number | null; moisture_pct: number | null; arsenic_dissolved_mg_l: number | null };
  kinetics: { mode: string; k_low: number; k_mid: number | null; k_high: number; source: string; label: string; duration_days: number; curve: { t_days: number; x_low: number; x_high: number; x_mid?: number }[] };
  mobilization: Partial<Record<Metal, { modelled: boolean; fraction: { low: number; mid?: number; high: number } | null; availability: { low: number; high: number; basis: string } | null; note: string | null }>>;
  residual_share: Partial<Record<Metal, { min: number; max: number }>>;
  scenarios: Record<"baseline" | "bioleaching" | "mycoremediation" | "combined", Scenario>;
  suitability: { category: string; label: string; factors: { factor: string; status: string; comment: string }[]; disclaimer: string };
  arsenic: { level: string; label: string; total_mg_kg: number | null; igeo: number | null; speciation_known: boolean; speciation_note: string | null; labile_fraction: number | null; dissolved_mg_l: number | null; fe_as_molar_ratio: number | null; fe_as_note: string; factors: string[]; limitations: string[] };
  stabilization: { category: string; label: string; factors: string[]; limitations: string[] };
  phytoremediation: { approaches: { key: string; name: string; removes_contaminant: boolean; comment: string }[]; constraints: string[] };
  environmental_risk: Risk;
  uncertainty: { level: string; label: string; criteria: { name: string; met: boolean }[]; criteria_met: number; criteria_total: number; caps: string[]; sources: { source: string; status: string; comment: string }[]; note: string };
  monte_carlo: null | { samples: number; assumption: string; initial_mass: Partial<Record<Metal, { p5_kg: number; p50_kg: number; p95_kg: number }>> };
  assumptions: string[]; limitations: string[]; explanation: string[];
  literature: { id: string; citation: string; doi: string }[];
}
export interface Simulation extends SimulationSummary { analysis_id: string | null; input: Record<string, unknown>; output: SimulationOutput }

export interface Report { id: string; number: string; title: string; site_id: string | null; simulation_id: string | null; site_name: string; author: string; model_version: string; is_demo: boolean; is_published: boolean; created_at: string; can_edit: boolean }
export interface Parameter { id: string; category: "regulatory_reference" | "kinetic_calibration"; name: string; metal: Metal | null; value: number | null; payload: { k_low: number; k_mid: number; k_high: number } | null; unit: string; source: string; effective_date: string; is_active: boolean }

export interface Overview {
  sites_count: number; simulations_count: number; elevated_risk_count: number; insufficient_count: number;
  mean_concentrations: { metal: Metal; mean_mg_kg: number | null; max_mg_kg: number | null; n: number }[];
  mean_trace_sum_mg_kg: number | null;
  recovery_potential: { low_t: number; high_t: number; metals: string[]; sites_counted: number; sites_without_estimate: number; includes_synthetic: boolean };
  recent_simulations: SimulationSummary[]; sites: Site[];
  notifications: { level: "info" | "warning" | "danger"; title: string; text: string; link: string | null }[];
  includes_synthetic: boolean;
}
export interface MetalsData { by_site: ({ site_id: string; name: string; region: string; is_synthetic: boolean; measured_at: string } & Partial<Record<Metal, number | null>>)[]; averages: Overview["mean_concentrations"]; waste_types: { waste_type: string; count: number; mass_t: number }[]; regions: string[]; all_waste_types: string[] }
export interface RisksData { distribution: { category: RiskCategory; label: string; count: number }[]; by_metal: ({ metal: Metal } & Record<RiskCategory, number>)[]; sites: { site_id: string; name: string; category: RiskCategory; label: string; drivers: string[] }[] }
export interface ScenariosData {
  comparison: { scenario: string; name: string; simulations: number; initial_kg: number; residual_low_kg: number; residual_high_kg: number; mobilized_low_kg: number; mobilized_high_kg: number; recovered_low_kg: number | null; recovered_high_kg: number | null; recovery_estimates: number }[];
  series: { id: string; title: string; site: string; date: string; initial_kg: number; residual_low_kg: number; residual_high_kg: number; mobilized_low_kg: number; mobilized_high_kg: number }[];
  timeline: { date: string; count: number; cumulative: number }[];
  sites_counted: number; metal: Metal | null; includes_synthetic: boolean; note: string;
}
export interface GeoSites { type: "FeatureCollection"; features: { type: "Feature"; geometry: { type: "Point"; coordinates: [number, number] }; properties: { id: string; name: string; region: string; city: string | null; waste_type: string; mass_t: number; risk: RiskCategory; risk_label: string; synthetic: boolean; coordinate_source: string; measured_at: string | null } }[] }
