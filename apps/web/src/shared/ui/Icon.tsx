import ActivityIcon from '@mui/icons-material/MonitorHeartOutlined';
import AlertIcon from '@mui/icons-material/WarningAmberOutlined';
import AuditIcon from '@mui/icons-material/FactCheckOutlined';
import BoxIcon from '@mui/icons-material/ExtensionOutlined';
import CheckIcon from '@mui/icons-material/CheckCircleOutlined';
import ChevronIcon from '@mui/icons-material/ChevronRight';
import ClockIcon from '@mui/icons-material/AccessTimeOutlined';
import GridIcon from '@mui/icons-material/DashboardOutlined';
import LogoIcon from '@mui/icons-material/WidgetsOutlined';
import NotesIcon from '@mui/icons-material/StickyNote2Outlined';

const ICONS = {
  chevron: ChevronIcon,
  logo: LogoIcon,
  grid: GridIcon,
  box: BoxIcon,
  check: CheckIcon,
  alert: AlertIcon,
  activity: ActivityIcon,
  clock: ClockIcon,
  notes: NotesIcon,
  audit: AuditIcon,
} as const;

export type IconName = keyof typeof ICONS;

/** Icon for a plugin in the sidebar: a known plugin gets its own, any other gets the generic one. */
export function pluginIconName(pluginId: string): IconName {
  if (pluginId === 'notes') return 'notes';
  if (pluginId === 'audit') return 'audit';
  return 'box';
}

export function Icon({ name, size = 20 }: { name: IconName; size?: number }): React.JSX.Element {
  const Component = ICONS[name];
  return <Component sx={{ fontSize: size }} aria-hidden="true" focusable="false" />;
}
