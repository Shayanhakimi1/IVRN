/**
 * Icon set: Phosphor (regular weight), one family for the whole product (taste-skill §3.C).
 * The SSR build has no React context, so the same icons work in server and client components.
 * Decorative by default: the surrounding text carries the meaning.
 */
import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import {
  Bell,
  Buildings,
  CalendarBlank,
  CaretDown,
  CaretLeft,
  ChartBar,
  ChartLineUp,
  CheckCircle,
  ClipboardText,
  Clock,
  ClockCounterClockwise,
  Copy,
  DownloadSimple,
  Folder,
  GearSix,
  Hash,
  ImageSquare,
  Info,
  Key,
  List,
  ListBullets,
  ListChecks,
  MagnifyingGlass,
  PaperPlaneTilt,
  PawPrint,
  Printer,
  Plus,
  Pulse,
  Receipt,
  ShieldCheck,
  SignOut,
  SquaresFour,
  Tag,
  Target,
  TrendUp,
  User,
  Users,
  WarningCircle,
  Waveform,
  X,
} from "@phosphor-icons/react/dist/ssr";

type P = { className?: string };

const make = (Glyph: PhosphorIcon) => {
  const Icon = ({ className = "size-5" }: P) => <Glyph className={className} weight="regular" aria-hidden focusable="false" />;
  return Icon;
};

export const InfoIcon = make(Info);
export const AlertIcon = make(WarningCircle);
export const CheckCircleIcon = make(CheckCircle);
export const ClockIcon = make(Clock);
export const UsersIcon = make(Users);
export const PawIcon = make(PawPrint);
export const PulseIcon = make(Pulse);
export const BuildingIcon = make(Buildings);
export const SearchIcon = make(MagnifyingGlass);
export const PlusIcon = make(Plus);
export const LogOutIcon = make(SignOut);
export const ShieldIcon = make(ShieldCheck);
export const ClipboardIcon = make(ClipboardText);
export const ChartIcon = make(ChartLineUp);
/** Points left (forward in RTL); rotate 180° for "back". */
export const ChevronIcon = make(CaretLeft);
export const CaretDownIcon = make(CaretDown);

/* App shell navigation (rehab_ui_full_package sidebar). */
export const GridIcon = make(SquaresFour);
export const FolderIcon = make(Folder);
export const CalendarIcon = make(CalendarBlank);
export const TargetIcon = make(Target);
export const TrendIcon = make(TrendUp);
export const ReportIcon = make(ChartBar);
export const FormIcon = make(ListChecks);
export const ModalityIcon = make(Waveform);
export const HashIcon = make(Hash);
export const KeyIcon = make(Key);
export const HistoryIcon = make(ClockCounterClockwise);
export const DownloadIcon = make(DownloadSimple);
export const SettingsIcon = make(GearSix);
export const BellIcon = make(Bell);
export const MenuIcon = make(List);
export const CloseIcon = make(X);
export const UserIcon = make(User);
export const ListIcon = make(ListBullets);
export const ReferralIcon = make(PaperPlaneTilt);
export const ReceiptIcon = make(Receipt);
export const ImageIcon = make(ImageSquare);
export const CopyIcon = make(Copy);
export const PriceIcon = make(Tag);
export const PrintIcon = make(Printer);
