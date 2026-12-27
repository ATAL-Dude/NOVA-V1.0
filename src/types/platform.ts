import actuatorImg from '../assets/images/project_robotics_actuator_1797760829177.jpg';
import pcbImg from '../assets/images/project_pcb_controller_1797760826737.jpg';
import lidarImg from '../assets/images/project_lidar_module_1797760829367.jpg';
import workbenchImg from '../assets/images/project_lab_workbench_1797760827117.jpg';

export const GENERATED_SHOWCASE_IMAGES = {
  actuator: actuatorImg,
  pcb: pcbImg,
  lidar: lidarImg,
  workbench: workbenchImg,
} as const;

export type ProjectCategory = 'Hardware' | 'Software' | 'Robotics' | 'Research';
export type ProjectStatus = 'Live' | 'Prototype' | 'In Progress' | 'Draft';
export type ReleaseCategory = 'Release' | 'Hardware' | 'Firmware' | 'Fix' | 'Announcement';
export type AccentPresetId = 'teal' | 'cobalt' | 'cyan' | 'emerald' | 'amber' | 'rose' | 'violet';
export type FeedbackType = 'suggestion' | 'bug' | 'feedback';
export type FeedbackStatus = 'New' | 'Reviewing' | 'Planned' | 'Fixed' | 'Rejected';
export type ChatChannel = 'general' | 'projects' | 'development' | 'ideas' | 'random';

export const CHAT_CHANNELS: { id: ChatChannel; label: string; topic: string }[] = [
  { id: 'general', label: 'general', topic: 'Daily team check-ins and announcements' },
  { id: 'projects', label: 'projects', topic: 'Build progress and hardware updates' },
  { id: 'development', label: 'development', topic: 'Code reviews, bugs, and deploys' },
  { id: 'ideas', label: 'ideas', topic: 'New concepts and experiments' },
  { id: 'random', label: 'random', topic: 'Quick notes and emoji banter' },
];

export interface TeamMemberProfile {
  id: string;
  name: string;
  username: string;
  title: string;
  bio: string;
  skills: string[];
  githubUrl: string;
  gitUrl?: string;
  websiteUrl?: string;
  contactEmail: string;
  avatarUrl: string;
  role: 'owner' | 'member';
  linkedEmail: string;
  visible: boolean;
  order: number;
  createdAt?: unknown;
  updatedAt?: unknown;
  isSeed?: boolean;
}

export interface ProjectCodeFile {
  name: string;
  language: string;
  code: string;
}

export interface ProjectItem {
  id: string;
  name: string;
  summary: string;
  description: string;
  category: ProjectCategory;
  status: ProjectStatus;
  technologies: string[];
  coverImage: string;
  githubUrl: string;
  demoUrl: string;
  docsUrl: string;
  codeSnippet: string;
  codeLanguage: string;
  codeFiles?: ProjectCodeFile[];
  published: boolean;
  authorUid?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  isSeed?: boolean;
}

export interface ReleaseEntry {
  id: string;
  version: string;
  title: string;
  summary: string;
  category: ReleaseCategory;
  projectId: string;
  projectName: string;
  published: boolean;
  authorUid?: string;
  authorName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdAtMs?: number;
  isSeed?: boolean;
}

export interface WorkComment {
  id: string;
  projectId: string;
  parentId: string;
  authorUid: string;
  authorName: string;
  authorRole: 'owner' | 'member' | 'visitor';
  message: string;
  createdAt?: unknown;
  createdAtMs?: number;
}

export interface FeedbackItem {
  id: string;
  type: FeedbackType;
  projectName: string;
  subject: string;
  message: string;
  senderUid: string;
  senderName: string;
  senderEmail: string;
  status: FeedbackStatus;
  reply: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdAtMs?: number;
}

export const REACTION_EMOJIS = ['👍', '❤️', '😂', '🚀', '🔥', '✅'] as const;

export interface ChatMessage {
  id: string;
  channel: string;
  participants: string[];
  senderUid: string;
  senderName: string;
  senderRole: 'owner' | 'member';
  text: string;
  replyToId: string;
  replyToSnippet: string;
  reactions: Record<string, string[]>;
  pinned: boolean;
  readBy: string[];
  createdAt?: unknown;
  createdAtMs?: number;
}

export interface UserPresence {
  uid: string;
  displayName: string;
  role: 'owner' | 'member' | 'visitor';
  status: 'online' | 'offline';
  typingIn: string;
  lastActiveAtMs?: number;
  typingAtMs?: number;
}

export interface TeamUserRecord {
  uid: string;
  displayName: string;
  email: string;
  role: 'owner' | 'member' | 'visitor';
  online: boolean;
  lastActiveAtMs: number;
  loginCount: number;
  lastMethod: 'google' | 'passcode' | 'directory';
  isPrimaryOwner: boolean;
}

export interface LoginSeriesPoint {
  dateKey: string;
  label: string;
  total: number;
  owners: number;
  members: number;
  visitors: number;
}

export interface LoginEvent {
  id: string;
  uid: string;
  displayName: string;
  role: 'owner' | 'member' | 'visitor';
  method: 'google' | 'passcode';
  createdAtMs?: number;
}

export interface AuditLogEntry {
  id: string;
  actorUid: string;
  actorName: string;
  action: string;
  target: string;
  createdAtMs?: number;
}

export interface SiteSettings {
  siteName: string;
  tagline: string;
  githubUrl: string;
  xUrl?: string;
  contactEmail: string;
  accentPreset?: AccentPresetId;
}

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  siteName: 'NOVA',
  tagline: 'Public engineering laboratory, project showcase, source code library, and private team workspace.',
  githubUrl: 'https://github.com',
  contactEmail: 'oxygenislife02@gmail.com',
  accentPreset: 'teal',
};

export const SEED_PROJECTS: ProjectItem[] = [
  {
    id: 'proj_harmonic_actuator',
    name: 'Kestrel Harmonic Actuator',
    summary: 'Compact brushless robotic joint module with zero-backlash strain-wave gearing and closed-loop FOC firmware.',
    description:
      'Designed inside NOVA for agile manipulator arms, Kestrel pairs a CNC-machined anodized housing with a custom 14-bit magnetic encoder and field-oriented torque control running at 20 kHz.\n\nThe open hardware package includes CAD STEP exports, thermal soak test notes, and real-time CAN-FD telemetry bindings for ROS 2 and Python.',
    category: 'Robotics',
    status: 'Prototype',
    technologies: ['C++', 'STM32', 'CAN-FD', 'ROS 2'],
    coverImage: GENERATED_SHOWCASE_IMAGES.actuator,
    githubUrl: 'https://github.com',
    demoUrl: '',
    docsUrl: 'https://github.com',
    codeLanguage: 'cpp',
    codeSnippet: `// Closed-loop torque update @ 20 kHz
struct FocState {
  float targetTorqueNm;
  float measuredCurrentA;
  float rotorAngleRad;
};

float computeCurrentCommand(const FocState& s, float kt) {
  const float desiredA = s.targetTorqueNm / kt;
  const float errorA = desiredA - s.measuredCurrentA;
  return errorA * 1.42f; // Tuned proportional gain
}`,
    codeFiles: [
      {
        name: 'foc_controller.hpp',
        language: 'cpp',
        code: `// Closed-loop torque update @ 20 kHz
struct FocState {
  float targetTorqueNm;
  float measuredCurrentA;
  float rotorAngleRad;
};

float computeCurrentCommand(const FocState& s, float kt) {
  const float desiredA = s.targetTorqueNm / kt;
  const float errorA = desiredA - s.measuredCurrentA;
  return errorA * 1.42f; // Tuned proportional gain
}`,
      },
      {
        name: 'can_telemetry.ts',
        language: 'typescript',
        code: `export interface JointFrame {
  nodeId: number;
  torqueNm: number;
  tempC: number;
}

export function decodeCanFrame(bytes: Uint8Array): JointFrame {
  const view = new DataView(bytes.buffer);
  return {
    nodeId: bytes[0] ?? 1,
    torqueNm: Number(view.getFloat32(1, true).toFixed(2)),
    tempC: Number(view.getFloat32(5, true).toFixed(1)),
  };
}`,
      },
    ],
    published: true,
    isSeed: true,
  },
  {
    id: 'proj_nova_core_pcb',
    name: 'Atlas Flight & Telemetry PCB',
    summary: 'Four-layer matte-black controller board with isolated power rails, IMU fusion, and USB-C diagnostics.',
    description:
      'Atlas serves as the unified brain across NOVA ground rovers and sensor test rigs. Its four-layer stackup separates high-current motor transients from low-noise analog telemetry lines.\n\nIncludes full KiCad schematics, bill of materials, and bring-up firmware written in Rust and TypeScript CLI tooling.',
    category: 'Hardware',
    status: 'Live',
    technologies: ['KiCad', 'Rust', 'Arduino', 'Python'],
    coverImage: GENERATED_SHOWCASE_IMAGES.pcb,
    githubUrl: 'https://github.com',
    demoUrl: '',
    docsUrl: 'https://github.com',
    codeLanguage: 'python',
    codeSnippet: `import struct

def decode_imu_packet(raw: bytes) -> dict:
    # Header (2B), accel xyz (3f), gyro xyz (3f), temp (f)
    _, ax, ay, az, gx, gy, gz, temp_c = struct.unpack("<H7f", raw)
    return {
        "accel_g": (round(ax, 3), round(ay, 3), round(az, 3)),
        "gyro_dps": (round(gx, 2), round(gy, 2), round(gz, 2)),
        "temp_c": round(temp_c, 1),
    }`,
    codeFiles: [
      {
        name: 'imu_decoder.py',
        language: 'python',
        code: `import struct

def decode_imu_packet(raw: bytes) -> dict:
    # Header (2B), accel xyz (3f), gyro xyz (3f), temp (f)
    _, ax, ay, az, gx, gy, gz, temp_c = struct.unpack("<H7f", raw)
    return {
        "accel_g": (round(ax, 3), round(ay, 3), round(az, 3)),
        "gyro_dps": (round(gx, 2), round(gy, 2), round(gz, 2)),
        "temp_c": round(temp_c, 1),
    }`,
      },
      {
        name: 'rail_monitor.rs',
        language: 'rust',
        code: `pub struct RailStatus {
    pub bus_mv: u16,
    pub logic_mv: u16,
}

pub fn rails_healthy(status: &RailStatus) -> bool {
    status.bus_mv >= 11200 && (3200..=3420).contains(&status.logic_mv)
}`,
      },
    ],
    published: true,
    isSeed: true,
  },
  {
    id: 'proj_obsidian_lidar',
    name: 'Meridian Solid-State LiDAR',
    summary: 'Short-range optical depth module delivering crisp point clouds for indoor mapping and obstacle avoidance.',
    description:
      'Meridian explores affordable time-of-flight scanning inside a sealed cylindrical aluminum shell. Built-in filtering suppresses ambient glare while streaming lightweight WebSocket frames to the browser visualizer.',
    category: 'Research',
    status: 'In Progress',
    technologies: ['Python', 'WebGL', 'C++', 'TypeScript'],
    coverImage: GENERATED_SHOWCASE_IMAGES.lidar,
    githubUrl: 'https://github.com',
    demoUrl: '',
    docsUrl: 'https://github.com',
    codeLanguage: 'typescript',
    codeSnippet: `export interface LidarPoint {
  angleDeg: number;
  distanceMm: number;
  intensity: number;
}

export function polarToCartesian(pt: LidarPoint) {
  const rad = (pt.angleDeg * Math.PI) / 180;
  return {
    x: Number((pt.distanceMm * Math.cos(rad)).toFixed(1)),
    y: Number((pt.distanceMm * Math.sin(rad)).toFixed(1)),
  };
}`,
    codeFiles: [
      {
        name: 'point_cloud.ts',
        language: 'typescript',
        code: `export interface LidarPoint {
  angleDeg: number;
  distanceMm: number;
  intensity: number;
}

export function polarToCartesian(pt: LidarPoint) {
  const rad = (pt.angleDeg * Math.PI) / 180;
  return {
    x: Number((pt.distanceMm * Math.cos(rad)).toFixed(1)),
    y: Number((pt.distanceMm * Math.sin(rad)).toFixed(1)),
  };
}`,
      },
    ],
    published: true,
    isSeed: true,
  },
  {
    id: 'proj_bench_diagnostics',
    name: 'BenchOS Diagnostics Suite',
    summary: 'Browser-based oscilloscope parser, firmware flasher, and lab notebook synchronizing test sweeps across the team.',
    description:
      'BenchOS streamlines hardware debugging sessions by turning serial CSV dumps into instant plots, annotated test logs, and shareable regression checks stored cleanly inside NOVA.',
    category: 'Software',
    status: 'Live',
    technologies: ['TypeScript', 'React', 'WebSerial', 'Tailwind'],
    coverImage: GENERATED_SHOWCASE_IMAGES.workbench,
    githubUrl: 'https://github.com',
    demoUrl: '',
    docsUrl: 'https://github.com',
    codeLanguage: 'typescript',
    codeSnippet: `export async function openSerialStream(baudRate = 115200) {
  const nav = navigator as Navigator & { serial?: { requestPort: () => Promise<any> } };
  if (!nav.serial) throw new Error('WebSerial is not supported in this browser.');
  const port = await nav.serial.requestPort();
  await port.open({ baudRate });
  return port;
}`,
    codeFiles: [
      {
        name: 'webserial.ts',
        language: 'typescript',
        code: `export async function openSerialStream(baudRate = 115200) {
  const nav = navigator as Navigator & { serial?: { requestPort: () => Promise<any> } };
  if (!nav.serial) throw new Error('WebSerial is not supported in this browser.');
  const port = await nav.serial.requestPort();
  await port.open({ baudRate });
  return port;
}`,
      },
    ],
    published: true,
    isSeed: true,
  },
];

export const SEED_RELEASES: ReleaseEntry[] = [
  {
    id: 'rel_nova_v24',
    version: 'v2.4.0',
    title: 'Multi-File Code Explorer, Checklists & Installable PWA',
    summary:
      'Added multi-file syntax-colored source tabs on project builds, interactive visitor upvotes, inline Notion slash filtering with checklists/lists/toggles, Owner accent theme presets, and offline PWA installation.',
    category: 'Release',
    projectId: 'proj_bench_diagnostics',
    projectName: 'BenchOS Diagnostics Suite',
    published: true,
    authorName: 'Shibam Mandal',
    createdAtMs: Date.now() - 1000 * 60 * 60 * 6,
    isSeed: true,
  },
  {
    id: 'rel_kestrel_foc',
    version: 'v1.8.2',
    title: 'Kestrel 20 kHz FOC Gain Tuning & CAN-FD Frame Binding',
    summary:
      'Reduced phase current ripple under rapid step torque commands by 18% and published matching TypeScript CAN-FD telemetry bindings for live bench diagnostics.',
    category: 'Firmware',
    projectId: 'proj_harmonic_actuator',
    projectName: 'Kestrel Harmonic Actuator',
    published: true,
    authorName: 'Argha Bhowmik',
    createdAtMs: Date.now() - 1000 * 60 * 60 * 24 * 3,
    isSeed: true,
  },
  {
    id: 'rel_atlas_rev_c',
    version: 'Rev C',
    title: 'Atlas 4-Layer Telemetry PCB Isolation Update',
    summary:
      'Moved buck-converter switching nodes away from SPI IMU traces and verified thermal stability during 4-hour continuous bench soak testing.',
    category: 'Hardware',
    projectId: 'proj_nova_core_pcb',
    projectName: 'Atlas Flight & Telemetry PCB',
    published: true,
    authorName: 'Shibam Mandal',
    createdAtMs: Date.now() - 1000 * 60 * 60 * 24 * 8,
    isSeed: true,
  },
];

export const SEED_TEAM_MEMBERS: TeamMemberProfile[] = [
  {
    id: 'seed_owner_oxygen',
    name: 'Shibam Mandal',
    username: 'oxygenislife02',
    title: 'Co-Founder & Lead Systems Engineer',
    bio: 'Architecting NOVA hardware platforms, embedded firmware, and full-stack developer tooling.',
    skills: ['TypeScript', 'Robotics', 'Embedded C++', 'Hardware'],
    githubUrl: 'https://github.com',
    contactEmail: 'oxygenislife02@gmail.com',
    avatarUrl: '',
    role: 'owner',
    linkedEmail: 'oxygenislife02@gmail.com',
    visible: true,
    order: 0,
    isSeed: true,
  },
  {
    id: 'seed_owner_argha',
    name: 'Argha Bhowmik',
    username: 'arghabhowmik009',
    title: 'Co-Founder & Engineering Lead',
    bio: 'Leading systems architecture, prototyping workflows, and collaborative engineering operations at NOVA.',
    skills: ['Python', 'Full-Stack', 'PCB Design', 'Research'],
    githubUrl: 'https://github.com',
    contactEmail: 'arghabhowmik009@gmail.com',
    avatarUrl: '',
    role: 'owner',
    linkedEmail: 'arghabhowmik009@gmail.com',
    visible: true,
    order: 1,
    isSeed: true,
  },
];

export const QUICK_EMOJIS = [
  '👍', '🔥', '🚀', '✅', '🎉', '💡', '🛠️', '⚡',
  '😄', '🙌', '👀', '❤️', '🤝', '📌', '🧪', '🐛',
  '📦', '💻', '🤖', '✨', '⏱️', '🎯', '🙏', '💬',
];
