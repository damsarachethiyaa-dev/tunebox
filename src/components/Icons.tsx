import React from 'react';
import {
  ArrowSquareOutIcon as ArrowSquareOut,
  ArrowClockwiseIcon as ArrowClockwise,
  CameraIcon as Camera,
  FloppyDiskIcon as FloppyDisk,
  ImageSquareIcon as ImageSquare,
  MonitorIcon as Monitor,
  PencilSimpleIcon as PencilSimple,
  SlidersHorizontalIcon as SlidersHorizontal,
  SparkleIcon as Sparkle,
  ThumbsDownIcon as ThumbsDown,
  UserIcon as User,
  WarningIcon as Warning,
  ArrowsOutSimpleIcon as ArrowsOutSimple,
  InfoIcon as Info,
  BellIcon as Bell,
  CaretLeftIcon as CaretLeft,
  CaretRightIcon as CaretRight,
  CheckIcon as Check,
  CheckCircleIcon as CheckCircle,
  ClockIcon as Clock,
  CompassIcon as Compass,
  CornersOutIcon as CornersOut,
  DotsSixVerticalIcon as DotsSixVertical,
  DotsThreeIcon as DotsThree,
  KeyboardIcon as Keyboard,
  GearSixIcon as GearSix,
  GridNineIcon as GridNine,
  HeartIcon as Heart,
  HouseSimpleIcon as HouseSimple,
  LinkSimpleIcon as LinkSimple,
  ListBulletsIcon as ListBullets,
  MagnifyingGlassIcon as MagnifyingGlass,
  MicrophoneStageIcon as MicrophoneStage,
  MoonIcon as Moon,
  MusicNotesPlusIcon as MusicNotesPlus,
  PauseIcon as Pause,
  PictureInPictureIcon as PictureInPicture,
  PlayIcon as Play,
  PlusIcon as Plus,
  PlusCircleIcon as PlusCircle,
  QueueIcon as Queue,
  RepeatIcon as Repeat,
  RowsIcon as Rows,
  SealCheckIcon as SealCheck,
  ShuffleIcon as Shuffle,
  SkipBackIcon as SkipBack,
  SkipForwardIcon as SkipForward,
  SpeakerHighIcon as SpeakerHigh,
  SpeakerXIcon as SpeakerX,
  SquaresFourIcon as SquaresFour,
  StackIcon as Stack,
  StarIcon as Star,
  VinylRecordIcon as VinylRecord,
  XIcon as X,
  YoutubeLogoIcon as YoutubeLogo,
  type Icon,
  type IconWeight,
} from '@phosphor-icons/react';

interface IconProps extends React.SVGProps<SVGSVGElement> {
  size?: number;
}

/**
 * TuneBox brand mark: a music cube with sound bars on the red side and a play button on the right.
 * `face` colors the top and right sides, `ink` the play button. Below 24px the bars are dropped
 * and the play button grows so the mark stays readable. With `playing`, the bars dance.
 */
export const TuneBoxMark: React.FC<IconProps & { face?: string; ink?: string; playing?: boolean }> = ({
  size = 32,
  face = '#ffffff',
  ink = '#0a0a0a',
  playing = false,
  ...props
}) => {
  const simple = size < 24;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      {...props}
    >
      <g strokeWidth="22" strokeLinejoin="round">
        <path d="M256 30L440 136L256 242L72 136Z" fill={face} stroke={face} />
        <path d="M54 178L236 283V488L54 383Z" fill="var(--brand)" stroke="var(--brand)" />
        <path d="M458 178L276 283V488L458 383Z" fill={face} stroke={face} />
      </g>
      {!simple && (
        <g
          className={`tb-bars ${playing ? 'playing' : ''}`}
          stroke="#ffffff"
          strokeWidth="28"
          strokeLinecap="round"
        >
          <path d="M98 268V336" />
          <path d="M145 258V400" />
          <path d="M192 336V384" />
        </g>
      )}
      <path
        d={simple ? 'M322 312V432L420 316Z' : 'M326 318V420L410 322Z'}
        fill={ink}
        stroke={ink}
        strokeWidth={simple ? 28 : 20}
        strokeLinejoin="round"
      />
    </svg>
  );
};

export const TuneBoxWordmark: React.FC<{
  height?: number;
  color?: string;
  ink?: string;
  playing?: boolean;
}> = ({ height = 28, color = '#ffffff', ink, playing }) => (
  <span
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: Math.round(height * 0.28),
      color,
      fontWeight: 800,
      fontSize: Math.round(height * 0.82),
      letterSpacing: '-0.04em',
      lineHeight: 1,
      userSelect: 'none',
    }}
  >
    <TuneBoxMark size={height} face={color} ink={ink} playing={playing} />
    <span>TuneBox</span>
  </span>
);

/* ---------------------------------------------------------------------
   Interface icons: Phosphor, one family throughout. "bold" for actions and
   "fill" for anything that is on, playing or selected.
   --------------------------------------------------------------------- */
const icon = (Glyph: Icon, weight: IconWeight, defaultSize: number, color?: string): React.FC<IconProps> => {
  const TuneBoxIcon: React.FC<IconProps> = ({ size = defaultSize, ref: _ref, ...props }) => (
    <Glyph size={size} weight={weight} color={color} aria-hidden="true" {...props} />
  );
  return TuneBoxIcon;
};

export const HomeFilledIcon = icon(HouseSimple, 'fill', 24);
export const HomeOutlineIcon = icon(HouseSimple, 'bold', 24);
export const SearchIcon = icon(MagnifyingGlass, 'bold', 24);
export const BrowseOutlineIcon = icon(Compass, 'bold', 24);
export const BrowseFilledIcon = icon(Compass, 'fill', 24);
export const CloseIcon = icon(X, 'bold', 16);
export const PlusIcon = icon(Plus, 'bold', 16);
export const ExpandArrowsIcon = icon(ArrowsOutSimple, 'bold', 16);
export const LibraryBooksIcon = icon(Stack, 'bold', 24);
export const CollapseSidebarIcon = icon(Stack, 'bold', 18);
export const BellIcon = icon(Bell, 'bold', 16);
export const BellFilledIcon = icon(Bell, 'fill', 16);
export const PlayIcon = icon(Play, 'fill', 24);
export const PauseIcon = icon(Pause, 'fill', 24);
export const ShuffleIcon = icon(Shuffle, 'bold', 16);
export const PrevIcon = icon(SkipBack, 'fill', 16);
export const NextIcon = icon(SkipForward, 'fill', 16);
export const RepeatIcon = icon(Repeat, 'bold', 16);
export const VerifiedBadgeIcon = icon(SealCheck, 'fill', 24, '#ffffff');
export const CheckCircleFilledIcon = icon(CheckCircle, 'fill', 16, '#ffffff');
export const PlusCircleOutlineIcon = icon(PlusCircle, 'bold', 16);
export const ClockIcon = icon(Clock, 'bold', 16);
export const MoreDotsIcon = icon(DotsThree, 'bold', 24);
export const ListMenuIcon = icon(ListBullets, 'bold', 16);
export const HeartFilledIcon = icon(Heart, 'fill', 20);
export const QueueIcon = icon(Queue, 'bold', 16);
export const NowPlayingViewIcon = icon(VinylRecord, 'bold', 16);
export const LyricsMicIcon = icon(MicrophoneStage, 'bold', 16);
export const VolumeHighIcon = icon(SpeakerHigh, 'bold', 16);
export const VolumeMutedIcon = icon(SpeakerX, 'bold', 16);
export const FullscreenIcon = icon(CornersOut, 'bold', 16);
export const ChevronLeftIcon = icon(CaretLeft, 'bold', 16);
export const ChevronRightIcon = icon(CaretRight, 'bold', 16);
export const PlaylistNoteIcon = icon(MusicNotesPlus, 'bold', 20);
export const MiniplayerIcon = icon(PictureInPicture, 'bold', 16);
export const StarIcon = icon(Star, 'fill', 14);
export const CheckIcon = icon(Check, 'bold', 14);
export const CompactListIcon = icon(Rows, 'bold', 16);
export const GridIcon = icon(SquaresFour, 'bold', 16);
export const CompactGridIcon = icon(GridNine, 'bold', 16);
export const CopyLinkIcon = icon(LinkSimple, 'bold', 16);
export const SettingsGearIcon = icon(GearSix, 'bold', 16);
export const OpenLinkIcon = icon(ArrowSquareOut, 'bold', 20);
export const InfoIcon = icon(Info, 'bold', 18);
export const RefreshIcon = icon(ArrowClockwise, 'bold', 16);
export const CameraIcon = icon(Camera, 'fill', 20);
export const DataIcon = icon(FloppyDisk, 'bold', 18);
export const PictureIcon = icon(ImageSquare, 'bold', 18);
export const ScreenIcon = icon(Monitor, 'bold', 18);
export const PencilIcon = icon(PencilSimple, 'bold', 16);
export const SlidersIcon = icon(SlidersHorizontal, 'bold', 18);
export const DragIcon = icon(DotsSixVertical, 'bold', 18);
export const KeyboardGlyph = icon(Keyboard, 'bold', 18);
export const MoonIcon = icon(Moon, 'bold', 18);
export const MoonFilledIcon = icon(Moon, 'fill', 18);
export const SparkleIcon = icon(Sparkle, 'fill', 16);
export const NotForMeIcon = icon(ThumbsDown, 'bold', 18);
export const PersonIcon = icon(User, 'bold', 18);
export const WarningIcon = icon(Warning, 'fill', 18);
export const YouTubeIcon = icon(YoutubeLogo, 'fill', 16);
