export type ThemeMode = 'dark' | 'high-contrast';

export type ConnectionStatus = 'live' | 'reconnecting' | 'paused';

export type TimeWindowMinutes = 1 | 5 | 15 | 60;

export interface ThresholdConfig {
  cpu_max: number;
  ram_max: number;
  ping_max: number;
  discord_webhook_url: string;
  discord_webhook_configured?: boolean;
}

export interface SysInfo {
  hostname: string;
  os: string;
  os_version: string;
  architecture: string;
  physical_cores: number;
  logical_cores: number;
  local_ip: string;
  boot_time: number;
  thresholds: ThresholdConfig;
}

export interface ProcessInfo {
  pid: number;
  name: string;
  cpu: number;
  ram: number;
}

export interface AlertEvent {
  id: number;
  ts: number;
  severity: 'warning' | 'critical' | string;
  metric: string;
  message: string;
}

export interface NetworkInterfaceInfo {
  name: string;
  ipv4: string;
  is_up: boolean;
  speed_mbps: number;
  rx_kbps: number;
  tx_kbps: number;
  errin: number;
  errout: number;
  dropin: number;
  dropout: number;
}

export interface NetworkConnectionCounts {
  established: number;
  listen: number;
  time_wait: number;
  total: number;
}

export interface NetworkConnectionEntry {
  status: string;
  port: number;
  local_addr: string;
  process: string;
  pid: number;
  count: number;
}

export interface NetworkConnectionsSummary {
  counts: NetworkConnectionCounts;
  top: NetworkConnectionEntry[];
}

export interface HistoryPoint {
  ts: number;
  cpu: number;
  ram: number;
  net_rx: number;
  net_tx: number;
  disk_read: number;
  disk_write: number;
  ping_cf: number | null;
  ping_google: number | null;
}

export interface MetricSnapshot extends HistoryPoint {
  cpu_per_core: number[];
  cpu_freq_mhz: number;
  ram_used_gb: number;
  ram_total_gb: number;
  swap: number;
  disk_percent: number;
  disk_used_gb: number;
  disk_total_gb: number;
  net_session_rx_mb: number;
  net_session_tx_mb: number;
  net_errors_total: number;
  net_drops_total: number;
  ping_cf_jitter: number;
  ping_google_jitter: number;
  ping_jitter_ms: number;
  ping_cf_loss_pct: number;
  ping_google_loss_pct: number;
  ping_packet_loss_pct: number;
  network_interfaces: NetworkInterfaceInfo[];
  network_connections: NetworkConnectionsSummary;
  uptime: number;
  processes: ProcessInfo[];
  active_alerts: string[];
  new_alerts: AlertEvent[];
  thresholds?: Partial<ThresholdConfig>;
}

export interface HistoryResponse {
  minutes: number;
  count: number;
  data: HistoryPoint[];
}

export interface AlertsResponse {
  alerts: AlertEvent[];
}

export interface ThresholdUpdateResponse {
  status: string;
  thresholds: ThresholdConfig;
}

export interface WebhookTestResponse {
  status: 'ok' | 'error';
  message?: string;
  detail?: string;
}
