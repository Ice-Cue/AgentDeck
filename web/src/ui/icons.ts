// Symbole, die in Konfigurationsdaten per Name verwendet werden dürfen.
import {
  Bookmark,
  BookOpen,
  Box,
  Folder,
  Globe,
  Star,
  Wrench,
  Bot,
  Command,
  Cpu,
  Eye,
  FileCode,
  FileDiff,
  FilePen,
  Folders,
  Gauge,
  HardDrive,
  FolderTree,
  Images,
  KeyRound,
  LayoutTemplate,
  List,
  type LucideIcon,
  Paperclip,
  Search,
  Server,
  Settings,
  SquareTerminal,
  Users,
} from "lucide-react";

export const ICONS: Record<string, LucideIcon> = {
  terminal: SquareTerminal,
  "file-code": FileCode,
  eye: Eye,
  "folder-tree": FolderTree,
  book: BookOpen,
  folders: Folders,
  list: List,
  cpu: Cpu,
  images: Images,
  diff: FileDiff,
  paperclip: Paperclip,
  users: Users,
  gauge: Gauge,
  "hard-drive": HardDrive,
  key: KeyRound,
  server: Server,
  settings: Settings,
  search: Search,
  layout: LayoutTemplate,
  command: Command,
  bot: Bot,
  rules: FilePen,
  // für Untermenüs
  folder: Folder,
  star: Star,
  wrench: Wrench,
  globe: Globe,
  box: Box,
  bookmark: Bookmark,
};

// Symbole zur Auswahl für Untermenüs
export const GROUP_ICONS = ["folder", "star", "wrench", "globe", "box", "bookmark", "server", "key", "cpu", "bot", "book", "terminal", "settings", "layout", "gauge"];

export function iconFor(name: string | undefined): LucideIcon {
  return (name && ICONS[name]) || LayoutTemplate;
}
