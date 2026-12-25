import type {Timestamp} from 'firebase/firestore';

export type AppLang = 'hi' | 'en';
export type UserRole =
  | 'user'
  | 'host'
  | 'agency'
  | 'moderator'
  | 'support'
  | 'finance_admin'
  | 'host_manager'
  | 'agency_manager'
  | 'support_admin'
  | 'security_admin'
  | 'admin'
  | 'super_admin';
export type RoomMode = 'video' | 'voice' | 'pk' | 'multi_guest';
export type WithdrawalStatus = 'pending' | 'processing' | 'successful' | 'failed' | 'rejected';

export interface UserProfile {
  uid: string;
  numericId: string;
  displayName: string;
  photoURL?: string;
  coverURL?: string;
  bio?: string;
  role: UserRole;
  isHost?: boolean;
  isVerified?: boolean;
  level?: number;
  vipTier?: number;
  hostLevel?: number;
  coins: number;
  diamonds: number;
  agencyDiamonds?: number;
  followersCount?: number;
  followingCount?: number;
  liveMinutes?: number;
  agencyId?: string;
  familyId?: string;
  language?: string;
  state?: string;
  frameId?: string;
  bubbleId?: string;
  referralCode?: string;
  referredBy?: string;
  streakDays?: number;
  lastClaimDate?: string;
  maskedPhone?: string;
  phoneHash?: string;
  phoneVerified?: boolean;
  accountLocked?: boolean;
  status: 'active' | 'deactivated' | 'suspended' | 'banned' | 'deleted';
  banReason?: string;
  createdAt?: Timestamp | Date | string;
  updatedAt?: Timestamp | Date | string;
}

export interface DeviceSession {
  id?: string;
  deviceName: string;
  platform?: string;
  browser?: string;
  revoked: boolean;
  lastActiveAt?: Timestamp | Date | string;
}

export interface LoginHistoryEntry {
  id?: string;
  eventType: string;
  deviceLabel: string;
  suspicious: boolean;
  details?: string;
  createdAt?: Timestamp | Date | string;
}

export interface BlockedUserEntry {
  id?: string;
  blockedUid: string;
  displayName: string;
  createdAt?: Timestamp | Date | string;
}

export interface PhoneChangeEntry {
  id?: string;
  oldMasked: string;
  newMasked: string;
  createdAt?: Timestamp | Date | string;
}

export interface CompanyExpense {
  id?: string;
  category: 'server' | 'advertising' | 'refund' | 'operations' | 'tax' | 'other';
  amountInr: number;
  note: string;
  actorId: string;
  createdAt?: Timestamp | Date | string;
}

export interface BroadcastNotice {
  id?: string;
  target: 'all' | 'hosts' | 'agencies' | 'security' | 'events' | 'updates';
  title: string;
  body: string;
  actorId: string;
  createdAt?: Timestamp | Date | string;
}

export interface SystemConfig {
  maintenanceMode: boolean;
  liveEnabled: boolean;
  bannerText?: string;
  defaultLanguage?: string;
  defaultCountry?: string;
  appVersion?: string;
  apkDownloadUrl?: string;
  updatedAt?: Timestamp | Date | string;
}

export interface PrivateUserInfo {
  uid: string;
  email?: string;
  phone?: string;
  upiId?: string;
  bankName?: string;
  accountLast4?: string;
  ifsc?: string;
  panLast4?: string;
  kycStatus: 'unverified' | 'pending' | 'verified' | 'rejected';
  ageConfirmed: boolean;
  twoFactorEnabled?: boolean;
  hostContractAcceptedAt?: string;
  updatedAt?: Timestamp | Date | string;
}

export interface WalletTransaction {
  id?: string;
  userId: string;
  type:
    | 'recharge'
    | 'gift_sent'
    | 'gift_received'
    | 'commission'
    | 'daily_reward'
    | 'mission'
    | 'game_win'
    | 'store_purchase'
    | 'withdrawal'
    | 'refund'
    | 'admin_adjust'
    | 'referral';
  currency: 'coins' | 'diamonds' | 'inr';
  amount: number;
  feeAmount: number;
  description: string;
  referenceId?: string;
  createdAt?: Timestamp | Date | string;
}

export interface LiveRoom {
  id: string;
  hostId: string;
  hostName: string;
  hostPhoto?: string;
  title: string;
  mode: RoomMode;
  visibility: 'public' | 'vip' | 'private';
  hasPassword?: boolean;
  language: string;
  state?: string;
  theme?: string;
  category?: string;
  viewersCount: number;
  likesCount: number;
  giftDiamonds: number;
  pkActive?: boolean;
  pkOpponentName?: string;
  pkScoreA?: number;
  pkScoreB?: number;
  status: 'live' | 'ended';
  isDemoShowcase?: boolean;
  createdAt?: Timestamp | Date | string;
  updatedAt?: Timestamp | Date | string;
}

export interface GiftItem {
  id: string;
  name: string;
  nameHi: string;
  category: 'small' | 'large' | 'animated' | '3d' | 'festival' | 'birthday' | 'vip' | 'limited';
  coins: number;
  hostDiamonds: number;
  agencyDiamonds: number;
  icon: string;
  imageUrl?: string;
  active: boolean;
}

export interface GiftRecord {
  id?: string;
  senderId: string;
  senderName: string;
  receiverId: string;
  receiverName: string;
  roomId: string;
  giftName: string;
  coins: number;
  hostDiamonds: number;
  agencyDiamonds: number;
  platformFeeCoins: number;
  createdAt?: Timestamp | Date | string;
}

export interface WithdrawalRequest {
  id?: string;
  userId: string;
  userName: string;
  walletType: 'host' | 'agency' | 'user';
  diamondsUsed: number;
  grossInr: number;
  tdsInr: number;
  platformFeeInr: number;
  netInr: number;
  method: 'UPI' | 'IMPS' | 'NEFT' | 'BANK_TRANSFER';
  maskedDestination: string;
  status: WithdrawalStatus;
  failureReason?: string;
  receiptNo: string;
  adminNote?: string;
  createdAt?: Timestamp | Date | string;
  updatedAt?: Timestamp | Date | string;
}

export interface Agency {
  id?: string;
  ownerId: string;
  name: string;
  code: string;
  tier: 'standard' | 'gold' | 'super';
  commissionRatePct: number;
  hostCount: number;
  totalEarningsInr?: number;
  verified?: boolean;
  createdAt?: Timestamp | Date | string;
}

export interface AgencyApplication {
  id?: string;
  applicantId: string;
  applicantName: string;
  agencyId: string;
  agencyName: string;
  note?: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt?: Timestamp | Date | string;
}

export interface FamilyGroup {
  id?: string;
  leaderId: string;
  name: string;
  groupType: 'family' | 'club';
  description?: string;
  score: number;
  memberCount: number;
  createdAt?: Timestamp | Date | string;
}

export interface SocialPost {
  id?: string;
  authorId: string;
  authorName: string;
  authorPhoto?: string;
  content: string;
  mediaUrl?: string;
  category?: string;
  likesCount: number;
  commentsCount: number;
  createdAt?: Timestamp | Date | string;
}

export interface SupportTicket {
  id?: string;
  userId: string;
  userName: string;
  category: 'support' | 'report_user' | 'payment' | 'host' | 'agency' | 'appeal' | 'bug';
  targetId?: string;
  subject: string;
  details: string;
  status: 'open' | 'in_review' | 'resolved' | 'closed';
  resolution?: string;
  createdAt?: Timestamp | Date | string;
  updatedAt?: Timestamp | Date | string;
}

export interface AppNotification {
  id?: string;
  userId: string;
  title: string;
  body: string;
  kind: 'gift' | 'live' | 'follow' | 'payout' | 'event' | 'security' | 'system';
  read: boolean;
  createdAt?: Timestamp | Date | string;
}

export interface AuditLog {
  id?: string;
  actorId: string;
  actorEmail?: string;
  action: string;
  targetId: string;
  reason: string;
  createdAt?: Timestamp | Date | string;
}

export interface AppEvent {
  id?: string;
  title: string;
  cadence: 'daily' | 'weekly' | 'monthly' | 'festival';
  description: string;
  prizeLabel: string;
  creatorId: string;
  participantsCount: number;
  createdAt?: Timestamp | Date | string;
}

export interface DirectMessage {
  id?: string;
  threadId: string;
  senderId: string;
  receiverId: string;
  text: string;
  createdAt?: Timestamp | Date | string;
}

export type AppView =
  | 'home'
  | 'voice'
  | 'social'
  | 'rankings'
  | 'wallet'
  | 'ecosystem'
  | 'profile'
  | 'admin';
