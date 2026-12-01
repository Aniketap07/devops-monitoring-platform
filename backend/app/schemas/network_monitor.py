from pydantic import BaseModel, ConfigDict
from typing import List, Optional, Dict, Any

class NetworkInterface(BaseModel):
    name: str
    status: str  # "UP" or "DOWN"
    speed_mbps: Optional[int] = None
    mtu: Optional[int] = None
    mac_address: Optional[str] = None
    ipv4_addresses: List[str] = []
    ipv6_addresses: List[str] = []
    rx_bytes: int = 0
    tx_bytes: int = 0
    rx_packets: int = 0
    tx_packets: int = 0
    rx_errors: int = 0
    tx_errors: int = 0
    rx_drops: int = 0
    tx_drops: int = 0
    rx_rate_kbps: float = 0.0
    tx_rate_kbps: float = 0.0

class NetworkConnection(BaseModel):
    protocol: str  # "tcp", "udp", "tcp6", "udp6"
    local_address: str
    local_port: int
    remote_address: Optional[str] = None
    remote_port: Optional[int] = None
    state: str  # "LISTEN", "ESTABLISHED", "TIME_WAIT", "CLOSE_WAIT", etc.
    pid: Optional[int] = None
    process_name: Optional[str] = None

class ListeningPort(BaseModel):
    port: int
    protocol: str  # "tcp", "udp"
    address: str   # "0.0.0.0", "127.0.0.1", "::", etc.
    process_name: Optional[str] = None
    pid: Optional[int] = None
    is_public: bool = False  # True if listening on 0.0.0.0 or ::

class RouteEntry(BaseModel):
    destination: str
    gateway: str
    genmask: Optional[str] = None
    flags: Optional[str] = None
    interface: str

class DnsConfig(BaseModel):
    nameservers: List[str] = []
    search_domains: List[str] = []

class PingPacket(BaseModel):
    seq: int
    bytes: Optional[int] = None
    time_ms: Optional[float] = None
    ttl: Optional[int] = None
    status: str = "success"  # "success", "timeout", "unreachable", "error"

class PingProbeResult(BaseModel):
    target: str
    label: str
    is_alive: bool
    rtt_avg_ms: Optional[float] = None
    rtt_min_ms: Optional[float] = None
    rtt_max_ms: Optional[float] = None
    jitter_ms: Optional[float] = None
    packet_loss_percent: float = 0.0
    packets_transmitted: int = 0
    packets_received: int = 0
    raw_output: Optional[str] = None
    packets: List[PingPacket] = []
    timestamp: Optional[str] = None

class PingCustomRequest(BaseModel):
    target: str
    count: int = 4
    packet_size: int = 32
    timeout_sec: int = 2

class PingMultiRequest(BaseModel):
    targets: List[str]
    count: int = 3

class PingMultiResponse(BaseModel):
    server_id: int
    results: List[PingProbeResult]
    timestamp: str

class NetworkOverviewResponse(BaseModel):
    server_id: int
    server_name: str
    is_local: bool
    total_rx_bytes: int
    total_tx_bytes: int
    current_rx_rate_kbps: float
    current_tx_rate_kbps: float
    interfaces: List[NetworkInterface]
    active_connections_count: int
    connections_by_state: Dict[str, int]
    listening_ports: List[ListeningPort]
    connections: List[NetworkConnection]
    routes: List[RouteEntry]
    dns: DnsConfig
    ping_probes: List[PingProbeResult]
    timestamp: str
