import React, { useState, useEffect, useCallback, useRef } from 'react';
import { StatusBar } from 'expo-status-bar';
import * as Network from 'expo-network';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Pdf from 'react-native-pdf';
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
  Modal,
  Image,
  ActivityIndicator,
  useWindowDimensions,
  Platform,
  StatusBar as RNStatusBar,
  FlatList,
  KeyboardAvoidingView,
  Linking,
} from 'react-native';
import { getChatSocket } from './chatSocket';

interface UserPermissions {
  canAddEntry: boolean;
  canCreateCategory: boolean;
  canDeleteEntry: boolean;
}

interface AttachedFile {
  kind: 'image' | 'pdf';
  title?: string;
  name: string;
  uri: string;
  mimeType?: string;
  size?: number;
}

interface PersonProfileBase {
  id: number;
  fullName: string;
  firstName: string;
  middleName: string;
  lastName: string;
  username: string;
  password: string;
  contactNumber: string;
  alternateNumber: string;
  email: string;
  residentialAddress: string;
  panNumber: string;
  aadhaarNumber: string;
  bloodGroup: string;
  profilePhotoUri?: string;
  userDocuments: AttachedFile[];
  status: 'active' | 'inactive';
  permissions: UserPermissions;
}

type UserAccount = PersonProfileBase;
type TrustyAccount = PersonProfileBase;

type EntryType = 'Zakat' | 'Chanda' | 'Donation' | 'Expense';
type ChatRole = 'user' | 'trusty' | 'admin';
type ChatSubTab = 'user' | 'trusty' | 'admin' | 'groups';

interface ChatGroup {
  id: string;
  name: string;
  memberKeys: string[];
  createdByKey: string;
}

interface ChatMediaAttachment {
  kind: 'image' | 'audio';
  uri: string;
  name: string;
  durationSec?: number;
}

interface ChatMessage {
  id: string;
  threadKey: string;
  senderKey: string;
  senderName: string;
  senderRole: ChatRole;
  text: string;
  attachment?: ChatMediaAttachment;
  createdAt: string;
  readByReceiver: boolean;
}

interface PrivateChatPeer {
  key: string;
  id: string;
  name: string;
  role: ChatRole | 'group';
  status: 'active' | 'inactive';
}

interface PresenceRecord {
  isOnline: boolean;
  lastSeenAt: string;
}

interface CategoryItem {
  id: number;
  name: string;
  defaultType: string;
}

type EntryFlow = 'in' | 'out';

interface ContributionEntry {
  id: number;
  receiptNo: string;
  entryType: EntryType | string;
  flowDirection?: EntryFlow;
  category: string;
  contributor: string;
  amount: number;
  date: string;
  entryTime?: string;
  note: string;
  createdBy: string;
}

interface DocumentRecord {
  id: number;
  docTitle: string;
  docRef: string;
  category: string;
  linkedName: string;
  date: string;
  uploadTime: string;
  notes: string;
  addedBy: string;
  attachment?: AttachedFile;
}

interface BeneficiaryRecord {
  id: number;
  name: string;
  mobileNumber: string;
  residentAddress: string;
  helpType: string;
}

type BeneficiaryFilterField =
  | 'all'
  | 'name'
  | 'mobileNumber'
  | 'residentAddress'
  | 'helpType';

type LoginRoleTab = 'admin' | 'user' | 'trusty';
type ActiveRole = null | 'admin' | 'user' | 'trusty';

type BottomDrawerMode =
  | null
  | 'category'
  | 'document'
  | 'beneficiary'
  | 'chat'
  | 'account';
type AccountSubTab =
  | 'overview'
  | 'createUser'
  | 'userList'
  | 'createTrusty'
  | 'trustyList'
  | 'appUpdate';

interface PreviewTarget {
  title: string;
  subtitle?: string;
  attachment: AttachedFile;
  onDelete?: () => void;
}

interface GitHubReleaseMeta {
  version?: string;
  buildNumber?: number;
  apkUrl?: string;
  updatedAt?: string;
}

const LATEST_RELEASE_JSON_URL =
  'https://raw.githubusercontent.com/Ayazsurti/NoorLedgerMobile/main/version.json';

// Har naye GitHub build ke saath ise update kar dena (v3 = 3, v4 = 4, ...)
const CURRENT_BUILD_NUMBER = 5;

const STORAGE_KEYS = {
  adminCreds: '@noorledger_admin_creds_v5',
  users: '@noorledger_users_v5',
  trusties: '@noorledger_trusties_v5',
  categories: '@noorledger_categories_v5',
  entries: '@noorledger_entries_v5',
  documents: '@noorledger_documents_v5',
  beneficiaries: '@noorledger_beneficiaries_v5',
  chatMessages: '@noorledger_chat_messages_v7',
  chatGroups: '@noorledger_chat_groups_v1',
  presence: '@noorledger_presence_v1',
  apkUpdateUrl: '@noorledger_apk_update_url_v1',
  typeFlows: '@noorledger_type_flows_v1',
};

const DEFAULT_ADMIN_CREDS = {
  username: 'admin',
  password: 'admin123',
};

const ENTRY_TYPES: EntryType[] = ['Zakat', 'Chanda', 'Donation', 'Expense'];
const DEFAULT_TYPE_FLOWS: Record<string, EntryFlow> = {
  Zakat: 'in',
  Chanda: 'in',
  Donation: 'in',
  Expense: 'out',
};
const HELP_TYPES = [
  'Ration',
  'Medical',
  'Education',
  'Zakat Aid',
  'Housing',
];
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];

const BENEFICIARY_FILTER_OPTIONS: {
  key: BeneficiaryFilterField;
  label: string;
}[] = [
  { key: 'all', label: 'All' },
  { key: 'name', label: 'Name' },
  { key: 'mobileNumber', label: 'Mobile Number' },
  { key: 'residentAddress', label: 'Resident Address' },
  { key: 'helpType', label: 'Help Type' },
];

const DEFAULT_CATEGORIES: CategoryItem[] = [
  { id: 1, name: 'Masjid Tameer', defaultType: 'Chanda' },
  { id: 2, name: 'Mustahiq & Yateem', defaultType: 'Zakat' },
  { id: 3, name: 'Madarsa & Taleem', defaultType: 'Donation' },
  { id: 4, name: 'Ration & Medical Help', defaultType: 'Expense' },
];

function getFlowForType(
  typeName: string,
  typeFlows?: Record<string, EntryFlow>
): EntryFlow {
  if (typeFlows && typeFlows[typeName]) {
    return typeFlows[typeName];
  }
  return typeName.toLowerCase() === 'expense' ? 'out' : 'in';
}

function buildPrivateThreadKey(a: string, b: string): string {
  return `dm:${[a, b].sort().join('__')}`;
}

function buildGroupThreadKey(groupId: string): string {
  return `group:${groupId}`;
}

function formatLastSeen(isoOrText?: string): string {
  if (!isoOrText) return 'Last seen recently';
  const d = new Date(isoOrText);
  if (Number.isNaN(d.getTime())) return isoOrText;
  return `Last seen ${d.toLocaleDateString()} • ${d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })}`;
}

function getFormattedNow(): { dateStr: string; timeStr: string } {
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10);
  const timeStr = now.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  return { dateStr, timeStr };
}

function buildFullName(
  firstName: string,
  middleName: string,
  lastName: string
): string {
  return [firstName.trim(), middleName.trim(), lastName.trim()]
    .filter(Boolean)
    .join(' ');
}

function getFileDisplayTitle(file: AttachedFile): string {
  return (
    file.title ||
    file.name ||
    (file.kind === 'image' ? 'Image' : 'PDF Document')
  ).trim();
}

function getImageExtension(file: AttachedFile): string {
  const fromName = (file.name || '').split('.').pop()?.toLowerCase();
  if (fromName === 'png') return 'png';
  if (fromName === 'webp') return 'webp';
  if (fromName === 'jpeg') return 'jpg';
  if (fromName === 'jpg') return 'jpg';

  const mime = (file.mimeType || '').toLowerCase();
  if (mime.includes('png')) return 'png';
  if (mime.includes('webp')) return 'webp';
  return 'jpg';
}

function sanitizeDownloadFilename(
  rawName: string,
  kind: 'image' | 'pdf',
  file?: AttachedFile
): string {
  const withoutTrailingPdf = rawName.replace(/(\.pdf)+$/i, '');
  const withoutTrailingImgExt = withoutTrailingPdf.replace(
    /\.(jpe?g|png|webp)$/i,
    ''
  );
  const base =
    (withoutTrailingImgExt || withoutTrailingPdf || rawName)
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .replace(/\.+$/, '') || (kind === 'image' ? 'photo' : 'document');

  if (kind === 'image') {
    const ext = file ? getImageExtension(file) : 'jpg';
    return `${base}.${ext}`;
  }

  return `${base}.pdf`;
}

async function ensureLocalPdfUri(uri: string, fileName: string): Promise<string> {
  if (!uri) return uri;
  if (uri.startsWith('file://')) return uri;

  try {
    const finalName = sanitizeDownloadFilename(fileName, 'pdf');
    const cacheDir = FileSystem.cacheDirectory;
    if (!cacheDir) return uri;
    const targetUri = `${cacheDir}${Date.now()}_${finalName}`;
    await FileSystem.copyAsync({ from: uri, to: targetUri });
    return targetUri;
  } catch {
    return uri;
  }
}

async function ensureLocalImageUri(
  uri: string,
  fileName: string,
  ext: string
): Promise<string> {
  if (!uri) return uri;
  if (uri.startsWith('file://')) return uri;

  try {
    const base =
      fileName
        .replace(/(\.pdf)+$/i, '')
        .replace(/\.(jpe?g|png|webp)$/i, '')
        .replace(/[^a-zA-Z0-9._-]/g, '_') || 'photo';
    const finalName = `${base}.${ext}`;
    const cacheDir = FileSystem.cacheDirectory;
    if (!cacheDir) return uri;
    const targetUri = `${cacheDir}${Date.now()}_${finalName}`;
    await FileSystem.copyAsync({ from: uri, to: targetUri });
    return targetUri;
  } catch {
    return uri;
  }
}

async function downloadImageAsJpg(fileItem: AttachedFile): Promise<void> {
  try {
    const rawLabel = getFileDisplayTitle(fileItem);
    const base =
      rawLabel
        .replace(/(\.pdf)+$/i, '')
        .replace(/\.(jpe?g|png|webp)$/i, '')
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .replace(/\.+$/, '') || 'chat_image';
    const jpgName = `${base}.jpg`;

    const localSourceUri = await ensureLocalImageUri(
      fileItem.uri,
      jpgName,
      'jpg'
    );
    const fileExists = await FileSystem.getInfoAsync(localSourceUri);
    if (!fileExists.exists) {
      Alert.alert('Download Failed', 'Image file local cache mein nahi mili.');
      return;
    }

    if (Platform.OS === 'android' && FileSystem.StorageAccessFramework) {
      try {
        const permissions =
          await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
        if (permissions.granted && permissions.directoryUri) {
          const base64Data = await FileSystem.readAsStringAsync(localSourceUri, {
            encoding: FileSystem.EncodingType.Base64,
          });
          const createdUri =
            await FileSystem.StorageAccessFramework.createFileAsync(
              permissions.directoryUri,
              jpgName,
              'image/jpeg'
            );
          await FileSystem.writeAsStringAsync(createdUri, base64Data, {
            encoding: FileSystem.EncodingType.Base64,
          });
          Alert.alert(
            'JPG Downloaded',
            `"${jpgName}" local storage mein save ho gayi hai.`
          );
          return;
        }
      } catch {
        // Fallback below
      }
    }

    const baseDir = FileSystem.documentDirectory || FileSystem.cacheDirectory;
    if (!baseDir) {
      Alert.alert('Download Failed', 'Device storage available nahi hai.');
      return;
    }

    const downloadsFolder = `${baseDir}Downloads/`;
    await FileSystem.makeDirectoryAsync(downloadsFolder, {
      intermediates: true,
    });
    const destinationUri = `${downloadsFolder}${Date.now()}_${jpgName}`;
    await FileSystem.copyAsync({ from: localSourceUri, to: destinationUri });
    Alert.alert(
      'JPG Downloaded',
      `"${jpgName}" Downloads folder mein save ho gayi hai.`
    );
  } catch {
    Alert.alert('Download Failed', 'JPG download nahi ho payi.');
  }
}

async function downloadFileToLocalStorage(fileItem: AttachedFile): Promise<void> {
  if (fileItem.kind === 'image') {
    await downloadImageAsJpg(fileItem);
    return;
  }

  try {
    const rawLabel = getFileDisplayTitle(fileItem);
    const safeFileName = sanitizeDownloadFilename(
      rawLabel || fileItem.name,
      fileItem.kind,
      fileItem
    );
    const localSourceUri = await ensureLocalPdfUri(fileItem.uri, safeFileName);

    const fileExists = await FileSystem.getInfoAsync(localSourceUri);
    if (!fileExists.exists) {
      Alert.alert(
        'Download Failed',
        'Source file local cache mein nahi mili. Kripya file dubara select karein.'
      );
      return;
    }

    if (Platform.OS === 'android' && FileSystem.StorageAccessFramework) {
      try {
        const permissions =
          await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
        if (permissions.granted && permissions.directoryUri) {
          const base64Data = await FileSystem.readAsStringAsync(localSourceUri, {
            encoding: FileSystem.EncodingType.Base64,
          });
          const createdUri =
            await FileSystem.StorageAccessFramework.createFileAsync(
              permissions.directoryUri,
              safeFileName,
              'application/pdf'
            );
          await FileSystem.writeAsStringAsync(createdUri, base64Data, {
            encoding: FileSystem.EncodingType.Base64,
          });
          Alert.alert(
            'Downloaded to Local Storage',
            `"${safeFileName}" local storage mein save ho gaya hai.`
          );
          return;
        }
      } catch {
        // Fallback below
      }
    }

    const baseDir = FileSystem.documentDirectory || FileSystem.cacheDirectory;
    if (!baseDir) {
      Alert.alert(
        'Download Failed',
        'Device storage directory available nahi hai.'
      );
      return;
    }

    const downloadsFolder = `${baseDir}Downloads/`;
    await FileSystem.makeDirectoryAsync(downloadsFolder, {
      intermediates: true,
    });
    const destinationUri = `${downloadsFolder}${Date.now()}_${safeFileName}`;
    await FileSystem.copyAsync({ from: localSourceUri, to: destinationUri });

    Alert.alert(
      'File Downloaded',
      `"${safeFileName}" app storage ke Downloads folder mein save ho gaya hai.`
    );
  } catch {
    Alert.alert(
      'Download Failed',
      'PDF local storage mein download nahi ho payi. Kripya dubara try karein.'
    );
  }
}

function NoorLedgerAppContent() {
  const [typeFlows, setTypeFlows] =
    useState<Record<string, EntryFlow>>(DEFAULT_TYPE_FLOWS);
  const [newTypeFlow, setNewTypeFlow] = useState<EntryFlow>('in');
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();

  const topInset =
    insets.top > 0
      ? insets.top
      : Platform.OS === 'android'
      ? RNStatusBar.currentHeight || 24
      : 0;
  const bottomInset =
    insets.bottom > 0 ? insets.bottom : Platform.OS === 'android' ? 16 : 0;
  const bottomBarHeight = 56;
  const headerEstimatedHeight = topInset + 56;

  const liveNetwork = Network.useNetworkState();
  const [hasInternet, setHasInternet] = useState<boolean | null>(null);
  const [checkingNet, setCheckingNet] = useState<boolean>(true);

  const verifyInternet = useCallback(async () => {
    setCheckingNet(true);
    try {
      const state = await Network.getNetworkStateAsync();
      const online =
        Boolean(state.isConnected) &&
        (state.isInternetReachable === undefined ||
          state.isInternetReachable === null ||
          Boolean(state.isInternetReachable));
      setHasInternet(online);
    } catch {
      setHasInternet(false);
    } finally {
      setCheckingNet(false);
    }
  }, []);

  useEffect(() => {
    void verifyInternet();
  }, [verifyInternet]);

  useEffect(() => {
    if (liveNetwork.isConnected === false) {
      setHasInternet(false);
    } else if (
      liveNetwork.isConnected === true &&
      liveNetwork.isInternetReachable !== false
    ) {
      setHasInternet(true);
    }
  }, [liveNetwork.isConnected, liveNetwork.isInternetReachable]);

  const [loginTab, setLoginTab] = useState<LoginRoleTab>('admin');
  const [role, setRole] = useState<ActiveRole>(null);
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);
  const [currentTrustyId, setCurrentTrustyId] = useState<number | null>(null);

  const [bottomDrawer, setBottomDrawer] = useState<BottomDrawerMode>(null);
  const [accountTab, setAccountTab] = useState<AccountSubTab>('overview');
  const [selectedReceipt, setSelectedReceipt] =
    useState<ContributionEntry | null>(null);
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);
  const [selectedPersonDetail, setSelectedPersonDetail] = useState<{
    roleLabel: 'User' | 'Trusty';
    profile: PersonProfileBase;
  } | null>(null);

  const [zoomScale, setZoomScale] = useState<number>(1);
  const [pdfCurrentPage, setPdfCurrentPage] = useState<number>(1);
  const [pdfTotalPages, setPdfTotalPages] = useState<number>(1);
  const [pdfResolvedUri, setPdfResolvedUri] = useState<string>('');
  const [pdfLoading, setPdfLoading] = useState<boolean>(false);
  const pdfRef = useRef<any>(null);

  const [storageReady, setStorageReady] = useState<boolean>(false);
  const [adminCreds, setAdminCreds] = useState(DEFAULT_ADMIN_CREDS);
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [trusties, setTrusties] = useState<TrustyAccount[]>([]);
  const [categories, setCategories] =
    useState<CategoryItem[]>(DEFAULT_CATEGORIES);
  const [entries, setEntries] = useState<ContributionEntry[]>([]);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [beneficiaries, setBeneficiaries] = useState<BeneficiaryRecord[]>([]);

  // App Update state (GitHub Releases + Direct Download Buttons)
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateStatusMsg, setUpdateStatusMsg] = useState('');
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [latestApkUrl, setLatestApkUrl] = useState('');
  const [latestReleaseInfo, setLatestReleaseInfo] =
    useState<GitHubReleaseMeta | null>(null);

  // Chat state (4 tabs + separate Chat Box Modal + Media + Presence + Socket.IO)
  const [chatSubTab, setChatSubTab] = useState<ChatSubTab>('user');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatGroups, setChatGroups] = useState<ChatGroup[]>([]);
  const [presenceMap, setPresenceMap] = useState<Record<string, PresenceRecord>>(
    {}
  );
  const [selectedPeerKey, setSelectedPeerKey] = useState<string | null>(null);
  const [chatWindowOpen, setChatWindowOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [selectedGroupMemberKeys, setSelectedGroupMemberKeys] = useState<
    string[]
  >([]);
  const [chatDraft, setChatDraft] = useState('');
  const [chatImageDraft, setChatImageDraft] =
    useState<ChatMediaAttachment | null>(null);
  const [chatAudioDraft, setChatAudioDraft] =
    useState<ChatMediaAttachment | null>(null);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const recorderRef = useRef<any>(null);
  const recordStartTimeRef = useRef<number>(0);
  const playerRef = useRef<any>(null);
  const chatListRef = useRef<FlatList<ChatMessage> | null>(null);

  useEffect(() => {
    let active = true;
    const loadPersistedData = async () => {
      try {
        const [
          savedAdminCreds,
          savedUsers,
          savedTrusties,
          savedCategories,
          savedEntries,
          savedDocuments,
          savedBeneficiaries,
          savedChatMessages,
          savedChatGroups,
          savedPresence,
          savedApkUrl,
          savedTypeFlows,
        ] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEYS.adminCreds),
          AsyncStorage.getItem(STORAGE_KEYS.users),
          AsyncStorage.getItem(STORAGE_KEYS.trusties),
          AsyncStorage.getItem(STORAGE_KEYS.categories),
          AsyncStorage.getItem(STORAGE_KEYS.entries),
          AsyncStorage.getItem(STORAGE_KEYS.documents),
          AsyncStorage.getItem(STORAGE_KEYS.beneficiaries),
          AsyncStorage.getItem(STORAGE_KEYS.chatMessages),
          AsyncStorage.getItem(STORAGE_KEYS.chatGroups),
          AsyncStorage.getItem(STORAGE_KEYS.presence),
          AsyncStorage.getItem(STORAGE_KEYS.apkUpdateUrl),
          AsyncStorage.getItem(STORAGE_KEYS.typeFlows),
        ]);

        if (!active) return;
        if (savedAdminCreds) {
          const parsedAdmin = JSON.parse(savedAdminCreds);
          if (parsedAdmin?.username && parsedAdmin?.password) {
            setAdminCreds({
              username: String(parsedAdmin.username),
              password: String(parsedAdmin.password),
            });
          }
        }
        if (savedUsers) {
          const parsedUsers: UserAccount[] = JSON.parse(savedUsers);
          setUsers(
            parsedUsers.map((u) => ({
              ...u,
              userDocuments: Array.isArray(u.userDocuments)
                ? u.userDocuments
                : [],
            }))
          );
        }
        if (savedTrusties) {
          const parsedTrusties: TrustyAccount[] = JSON.parse(savedTrusties);
          setTrusties(
            parsedTrusties.map((t) => ({
              ...t,
              userDocuments: Array.isArray(t.userDocuments)
                ? t.userDocuments
                : [],
            }))
          );
        }
        if (savedCategories) {
          const parsedCats: CategoryItem[] = JSON.parse(savedCategories);
          if (parsedCats.length > 0) setCategories(parsedCats);
        }
        if (savedEntries) setEntries(JSON.parse(savedEntries));
        if (savedDocuments) setDocuments(JSON.parse(savedDocuments));
        if (savedBeneficiaries) setBeneficiaries(JSON.parse(savedBeneficiaries));
        if (savedChatMessages) {
          const parsedChat: ChatMessage[] = JSON.parse(savedChatMessages);
          if (Array.isArray(parsedChat)) {
            setChatMessages(
              parsedChat.map((m) => ({
                ...m,
                threadKey: m.threadKey || 'dm:legacy',
                senderKey: m.senderKey || `${m.senderRole}:legacy`,
                readByReceiver: Boolean(m.readByReceiver),
              }))
            );
          }
        }
        if (savedChatGroups) {
          const parsedGroups: ChatGroup[] = JSON.parse(savedChatGroups);
          if (Array.isArray(parsedGroups)) setChatGroups(parsedGroups);
        }
        if (savedPresence) {
          const parsedPresence = JSON.parse(savedPresence);
          if (parsedPresence && typeof parsedPresence === 'object') {
            setPresenceMap(parsedPresence);
          }
        }
        if (savedApkUrl) {
          setLatestApkUrl(savedApkUrl);
        }
        if (savedTypeFlows) {
          const parsedFlows = JSON.parse(savedTypeFlows);
          if (parsedFlows && typeof parsedFlows === 'object') {
            setTypeFlows({ ...DEFAULT_TYPE_FLOWS, ...parsedFlows });
          }
        }
      } catch (err) {
        console.warn('AsyncStorage load error:', err);
      } finally {
        if (active) setStorageReady(true);
      }
    };
    void loadPersistedData();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!storageReady) return;
    void AsyncStorage.setItem(STORAGE_KEYS.typeFlows, JSON.stringify(typeFlows));
  }, [typeFlows, storageReady]);

  useEffect(() => {
    if (!storageReady) return;
    void AsyncStorage.setItem(
      STORAGE_KEYS.adminCreds,
      JSON.stringify(adminCreds)
    );
  }, [adminCreds, storageReady]);

  useEffect(() => {
    if (!storageReady) return;
    void AsyncStorage.setItem(STORAGE_KEYS.users, JSON.stringify(users));
  }, [users, storageReady]);

  useEffect(() => {
    if (!storageReady) return;
    void AsyncStorage.setItem(STORAGE_KEYS.trusties, JSON.stringify(trusties));
  }, [trusties, storageReady]);

  useEffect(() => {
    if (!storageReady) return;
    void AsyncStorage.setItem(
      STORAGE_KEYS.categories,
      JSON.stringify(categories)
    );
  }, [categories, storageReady]);

  useEffect(() => {
    if (!storageReady) return;
    void AsyncStorage.setItem(STORAGE_KEYS.entries, JSON.stringify(entries));
  }, [entries, storageReady]);

  useEffect(() => {
    if (!storageReady) return;
    void AsyncStorage.setItem(
      STORAGE_KEYS.documents,
      JSON.stringify(documents)
    );
  }, [documents, storageReady]);

  useEffect(() => {
    if (!storageReady) return;
    void AsyncStorage.setItem(
      STORAGE_KEYS.beneficiaries,
      JSON.stringify(beneficiaries)
    );
  }, [beneficiaries, storageReady]);

  useEffect(() => {
    if (!storageReady) return;
    void AsyncStorage.setItem(
      STORAGE_KEYS.chatMessages,
      JSON.stringify(chatMessages)
    );
  }, [chatMessages, storageReady]);

  useEffect(() => {
    if (!storageReady) return;
    void AsyncStorage.setItem(
      STORAGE_KEYS.chatGroups,
      JSON.stringify(chatGroups)
    );
  }, [chatGroups, storageReady]);

  useEffect(() => {
    if (!storageReady) return;
    void AsyncStorage.setItem(
      STORAGE_KEYS.presence,
      JSON.stringify(presenceMap)
    );
  }, [presenceMap, storageReady]);

  const currentUser =
    role === 'user'
      ? users.find((u) => u.id === currentUserId) || null
      : null;
  const currentTrusty =
    role === 'trusty'
      ? trusties.find((t) => t.id === currentTrustyId) || null
      : null;

  const myChatRole: ChatRole =
    role === 'admin' ? 'admin' : role === 'trusty' ? 'trusty' : 'user';
  const myChatId =
    role === 'admin'
      ? 'admin'
      : role === 'trusty'
      ? String(currentTrusty?.id ?? '')
      : String(currentUser?.id ?? '');
  const myChatKey = `${myChatRole}:${myChatId}`;
  const chatSenderName =
    role === 'admin'
      ? 'Admin'
      : role === 'trusty'
      ? currentTrusty?.fullName || 'Trusty'
      : currentUser?.fullName || 'User';

  const allDirectoryMembers: PrivateChatPeer[] = [
    {
      key: 'admin:admin',
      id: 'admin',
      name: 'Admin',
      role: 'admin',
      status: 'active',
    },
    ...users.map((u) => ({
      key: `user:${u.id}`,
      id: String(u.id),
      name: u.fullName,
      role: 'user' as ChatRole,
      status: u.status,
    })),
    ...trusties.map((t) => ({
      key: `trusty:${t.id}`,
      id: String(t.id),
      name: t.fullName,
      role: 'trusty' as ChatRole,
      status: t.status,
    })),
  ];

  const myGroupsAsPeers: PrivateChatPeer[] = chatGroups
    .filter((g) => g.memberKeys.includes(myChatKey))
    .map((g) => ({
      key: `group:${g.id}`,
      id: g.id,
      name: g.name,
      role: 'group',
      status: 'active',
    }));

  const userTabPeers: PrivateChatPeer[] = users
    .filter((u) => !(role === 'user' && u.id === currentUser?.id))
    .map((u) => ({
      key: `user:${u.id}`,
      id: String(u.id),
      name: u.fullName,
      role: 'user',
      status: u.status,
    }));

  const trustyTabPeers: PrivateChatPeer[] = trusties
    .filter((t) => !(role === 'trusty' && t.id === currentTrusty?.id))
    .map((t) => ({
      key: `trusty:${t.id}`,
      id: String(t.id),
      name: t.fullName,
      role: 'trusty',
      status: t.status,
    }));

  const adminTabPeers: PrivateChatPeer[] =
    role === 'admin'
      ? []
      : [
          {
            key: 'admin:admin',
            id: 'admin',
            name: 'Admin',
            role: 'admin',
            status: 'active',
          },
        ];

  const currentTabPeers: PrivateChatPeer[] =
    chatSubTab === 'user'
      ? userTabPeers
      : chatSubTab === 'trusty'
      ? trustyTabPeers
      : chatSubTab === 'admin'
      ? adminTabPeers
      : myGroupsAsPeers;

  const activePeer =
    allDirectoryMembers.find((p) => p.key === selectedPeerKey) ||
    myGroupsAsPeers.find((p) => p.key === selectedPeerKey) ||
    null;

  const activeThreadKey = activePeer
    ? activePeer.role === 'group'
      ? buildGroupThreadKey(activePeer.id)
      : buildPrivateThreadKey(myChatKey, activePeer.key)
    : null;

  useEffect(() => {
    if (!storageReady || !role || !myChatId) return;

    const nowIso = new Date().toISOString();
    setPresenceMap((prev) => ({
      ...prev,
      [myChatKey]: { isOnline: true, lastSeenAt: nowIso },
    }));

    const socket = getChatSocket();

    const onConnect = () => {
      socket.emit('presence:online', { userKey: myChatKey });
      if (activeThreadKey) {
        socket.emit('thread:join', { threadKey: activeThreadKey });
      }
    };

    const onHistory = ({
      threadKey,
      messages,
    }: {
      threadKey: string;
      messages: ChatMessage[];
    }) => {
      if (!threadKey || !Array.isArray(messages)) return;
      setChatMessages((prev) => {
        const others = prev.filter((m) => m.threadKey !== threadKey);
        const map = new Map<string, ChatMessage>();
        for (const m of [...others, ...messages]) {
          map.set(m.id, m);
        }
        return Array.from(map.values());
      });
    };

    const onNewMessage = (msg: ChatMessage) => {
      if (!msg?.id) return;
      setChatMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [...prev, msg];
      });
    };

    const onReadAck = ({
      threadKey,
      readerKey,
    }: {
      threadKey: string;
      readerKey: string;
    }) => {
      setChatMessages((prev) =>
        prev.map((m) =>
          m.threadKey === threadKey && m.senderKey !== readerKey
            ? { ...m, readByReceiver: true }
            : m
        )
      );
    };

    const onPresenceUpdate = (data: {
      userKey: string;
      isOnline: boolean;
      lastSeenAt: string;
    }) => {
      if (!data?.userKey) return;
      setPresenceMap((prev) => ({
        ...prev,
        [data.userKey]: {
          isOnline: Boolean(data.isOnline),
          lastSeenAt: data.lastSeenAt || new Date().toISOString(),
        },
      }));
    };

    socket.on('connect', onConnect);
    socket.on('thread:history', onHistory);
    socket.on('message:new', onNewMessage);
    socket.on('thread:read_ack', onReadAck);
    socket.on('presence:update', onPresenceUpdate);

    if (socket.connected) {
      onConnect();
    }

    return () => {
      socket.off('connect', onConnect);
      socket.off('thread:history', onHistory);
      socket.off('message:new', onNewMessage);
      socket.off('thread:read_ack', onReadAck);
      socket.off('presence:update', onPresenceUpdate);

      const offlineIso = new Date().toISOString();
      setPresenceMap((prev) => ({
        ...prev,
        [myChatKey]: { isOnline: false, lastSeenAt: offlineIso },
      }));
    };
  }, [storageReady, role, myChatKey, myChatId, activeThreadKey]);

  useEffect(() => {
    if (!chatWindowOpen || !activeThreadKey || !role) return;

    setChatMessages((prev) => {
      let changed = false;
      const next = prev.map((msg) => {
        if (
          msg.threadKey === activeThreadKey &&
          msg.senderKey !== myChatKey &&
          !msg.readByReceiver
        ) {
          changed = true;
          return { ...msg, readByReceiver: true };
        }
        return msg;
      });
      return changed ? next : prev;
    });

    const socket = getChatSocket();
    socket.emit('thread:join', { threadKey: activeThreadKey });
    socket.emit('thread:read', {
      threadKey: activeThreadKey,
      readerKey: myChatKey,
    });
  }, [chatWindowOpen, activeThreadKey, role, myChatKey]);

  useEffect(() => {
    return () => {
      if (playerRef.current) {
        try {
          playerRef.current.remove?.();
        } catch {
          // ignore
        }
        playerRef.current = null;
      }
    };
  }, []);

  const activeThreadMessages = activeThreadKey
    ? chatMessages.filter((msg) => msg.threadKey === activeThreadKey)
    : [];

  const getUnreadForPeer = (peer: PrivateChatPeer): number => {
    const tk =
      peer.role === 'group'
        ? buildGroupThreadKey(peer.id)
        : buildPrivateThreadKey(myChatKey, peer.key);
    return chatMessages.filter(
      (msg) =>
        msg.threadKey === tk &&
        msg.senderKey !== myChatKey &&
        !msg.readByReceiver
    ).length;
  };

  const adminUnreadCount = adminTabPeers.reduce(
    (sum, peer) => sum + getUnreadForPeer(peer),
    0
  );

  const totalUnreadChats = [
    ...userTabPeers,
    ...trustyTabPeers,
    ...adminTabPeers,
    ...myGroupsAsPeers,
  ].reduce((sum, peer) => sum + getUnreadForPeer(peer), 0);

  const openSeparateChatBox = (peer: PrivateChatPeer) => {
    setSelectedPeerKey(peer.key);
    setChatImageDraft(null);
    setChatAudioDraft(null);
    setChatWindowOpen(true);
  };

  const toggleGroupMember = (memberKey: string) => {
    if (memberKey === myChatKey) return;
    setSelectedGroupMemberKeys((prev) =>
      prev.includes(memberKey)
        ? prev.filter((k) => k !== memberKey)
        : [...prev, memberKey]
    );
  };

  const handleCreateChatGroup = () => {
    if (!role) return;
    const trimmed = newGroupName.trim();
    if (!trimmed) {
      Alert.alert('Missing Name', 'Group ka naam likhein.');
      return;
    }
    const members = Array.from(new Set([myChatKey, ...selectedGroupMemberKeys]));
    if (members.length < 2) {
      Alert.alert(
        'Select Members',
        'Group banane ke liye kam se kam 1 aur member select karein.'
      );
      return;
    }
    const newGroup: ChatGroup = {
      id: `grp_${Date.now()}`,
      name: trimmed,
      memberKeys: members,
      createdByKey: myChatKey,
    };
    setChatGroups((prev) => [newGroup, ...prev]);
    setNewGroupName('');
    setSelectedGroupMemberKeys([]);
    setSelectedPeerKey(`group:${newGroup.id}`);
    setChatWindowOpen(true);
  };

  const pickChatImage = async () => {
    Alert.alert('Send Image', 'Photo kaise choose karna chahte hain?', [
      {
        text: 'Camera',
        onPress: () => {
          void (async () => {
            const perm = await ImagePicker.requestCameraPermissionsAsync();
            if (!perm.granted) return;
            const res = await ImagePicker.launchCameraAsync({
              mediaTypes: ['images'],
              quality: 0.8,
            });
            if (!res.canceled && res.assets[0]) {
              const asset = res.assets[0];
              setChatImageDraft({
                kind: 'image',
                uri: asset.uri,
                name: asset.fileName || `chat_${Date.now()}.jpg`,
              });
            }
          })();
        },
      },
      {
        text: 'Gallery',
        onPress: () => {
          void (async () => {
            const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
            if (!perm.granted) return;
            const res = await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ['images'],
              quality: 0.8,
            });
            if (!res.canceled && res.assets[0]) {
              const asset = res.assets[0];
              setChatImageDraft({
                kind: 'image',
                uri: asset.uri,
                name: asset.fileName || `chat_${Date.now()}.jpg`,
              });
            }
          })();
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const toggleVoiceRecording = async () => {
    try {
      const expoAudioModule: any = await import('expo-audio').catch(
        () => null
      );
      const AudioModule = expoAudioModule?.AudioModule;
      const RecordingPresets = expoAudioModule?.RecordingPresets;

      if (!AudioModule || !RecordingPresets) {
        Alert.alert(
          'Voice Package Required',
          'Mic voice recording ke liye `npx expo install expo-audio` install karein.'
        );
        return;
      }

      if (!isRecordingVoice) {
        const perm = await AudioModule.requestRecordingPermissionsAsync();
        if (!perm?.granted) {
          Alert.alert(
            'Mic Permission Needed',
            'Voice message record karne ke liye microphone permission dein.'
          );
          return;
        }

        if (typeof AudioModule.setAudioModeAsync === 'function') {
          await AudioModule.setAudioModeAsync({
            allowsRecording: true,
            playsInSilentMode: true,
          });
        }

        const RecorderClass = expoAudioModule?.AudioRecorder;
        const recorder = RecorderClass
          ? new RecorderClass(RecordingPresets.HIGH_QUALITY)
          : new AudioModule.AudioRecorder(RecordingPresets.HIGH_QUALITY);

        await recorder.prepareToRecordAsync();
        recorder.record();
        recorderRef.current = recorder;
        recordStartTimeRef.current = Date.now();
        setIsRecordingVoice(true);
      } else {
        const recorder = recorderRef.current;
        recorderRef.current = null;
        setIsRecordingVoice(false);

        if (recorder) {
          await recorder.stop();
          const elapsedSec = Math.max(
            1,
            Math.round((Date.now() - recordStartTimeRef.current) / 1000)
          );
          const uri =
            recorder.uri ||
            recorder.getURI?.() ||
            recorder.status?.url ||
            '';

          if (uri) {
            setChatAudioDraft({
              kind: 'audio',
              uri,
              name: `voice_${Date.now()}.m4a`,
              durationSec: elapsedSec,
            });
          } else {
            Alert.alert('Recording Error', 'Audio file URI nahi mili.');
          }
        }
      }
    } catch {
      setIsRecordingVoice(false);
      Alert.alert('Recording Error', 'Voice record nahi ho payi.');
    }
  };

  const playVoiceMessage = async (msg: ChatMessage) => {
    if (!msg.attachment || msg.attachment.kind !== 'audio') return;
    try {
      const expoAudioModule: any = await import('expo-audio').catch(
        () => null
      );
      const createAudioPlayer = expoAudioModule?.createAudioPlayer;
      if (!createAudioPlayer) {
        Alert.alert(
          'Audio Player Required',
          'Voice play karne ke liye `expo-audio` install hona chahiye.'
        );
        return;
      }

      if (playingAudioId === msg.id && playerRef.current) {
        playerRef.current.pause?.();
        setPlayingAudioId(null);
        return;
      }

      if (playerRef.current) {
        try {
          playerRef.current.remove?.();
        } catch {
          // ignore
        }
        playerRef.current = null;
      }

      const player = createAudioPlayer({ uri: msg.attachment.uri });
      playerRef.current = player;
      setPlayingAudioId(msg.id);

      player.addListener?.('playbackStatusUpdate', (status: any) => {
        if (status?.didJustFinish) {
          setPlayingAudioId(null);
        }
      });

      player.play();
    } catch {
      setPlayingAudioId(null);
      Alert.alert('Playback Error', 'Voice message play nahi ho paya.');
    }
  };

  const handleSendPrivateMessage = () => {
    const trimmed = chatDraft.trim();
    const media = chatImageDraft || chatAudioDraft;
    if ((!trimmed && !media) || !role || !activePeer || !activeThreadKey) return;

    const { dateStr, timeStr } = getFormattedNow();
    const newMsg: ChatMessage = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      threadKey: activeThreadKey,
      senderKey: myChatKey,
      senderName: chatSenderName,
      senderRole: myChatRole,
      text: trimmed,
      attachment: media || undefined,
      createdAt: `${dateStr} • ${timeStr}`,
      readByReceiver: false,
    };

    setChatMessages((prev) => [...prev, newMsg]);
    getChatSocket().emit('message:send', newMsg);

    setChatDraft('');
    setChatImageDraft(null);
    setChatAudioDraft(null);
    setTimeout(() => {
      chatListRef.current?.scrollToEnd({ animated: true });
    }, 80);
  };

  const canAddEntry =
    role === 'admin' ||
    (role === 'user' && Boolean(currentUser?.permissions.canAddEntry)) ||
    (role === 'trusty' && Boolean(currentTrusty?.permissions.canAddEntry));
  const canCreateCategory =
    role === 'admin' ||
    (role === 'user' && Boolean(currentUser?.permissions.canCreateCategory)) ||
    (role === 'trusty' && Boolean(currentTrusty?.permissions.canCreateCategory));
  const canDeleteEntry =
    role === 'admin' ||
    (role === 'user' && Boolean(currentUser?.permissions.canDeleteEntry)) ||
    (role === 'trusty' && Boolean(currentTrusty?.permissions.canDeleteEntry));

  // Login states
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');

  // Create user states
  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [lastName, setLastName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [alternateNumber, setAlternateNumber] = useState('');
  const [email, setEmail] = useState('');
  const [residentialAddress, setResidentialAddress] = useState('');
  const [panNumber, setPanNumber] = useState('');
  const [aadhaarNumber, setAadhaarNumber] = useState('');
  const [bloodGroup, setBloodGroup] = useState<string>(BLOOD_GROUPS[0]);
  const [profilePhotoUri, setProfilePhotoUri] = useState<string | undefined>(
    undefined
  );
  const [userDocTitleInput, setUserDocTitleInput] = useState('');
  const [userPdfDocs, setUserPdfDocs] = useState<AttachedFile[]>([]);
  const [status, setStatus] = useState<'active' | 'inactive'>('active');
  const [permAddEntry, setPermAddEntry] = useState(true);
  const [permCreateCategory, setPermCreateCategory] = useState(false);
  const [permDeleteEntry, setPermDeleteEntry] = useState(false);
  const [createUserMsg, setCreateUserMsg] = useState('');

  // Create Trusty states
  const [tFirstName, setTFirstName] = useState('');
  const [tMiddleName, setTMiddleName] = useState('');
  const [tLastName, setTLastName] = useState('');
  const [tUsername, setTUsername] = useState('');
  const [tPassword, setTPassword] = useState('');
  const [tContactNumber, setTContactNumber] = useState('');
  const [tAlternateNumber, setTAlternateNumber] = useState('');
  const [tEmail, setTEmail] = useState('');
  const [tResidentialAddress, setTResidentialAddress] = useState('');
  const [tPanNumber, setTPanNumber] = useState('');
  const [tAadhaarNumber, setTAadhaarNumber] = useState('');
  const [tBloodGroup, setTBloodGroup] = useState<string>(BLOOD_GROUPS[0]);
  const [tProfilePhotoUri, setTProfilePhotoUri] = useState<string | undefined>(
    undefined
  );
  const [trustyDocTitleInput, setTrustyDocTitleInput] = useState('');
  const [trustyPdfDocs, setTrustyPdfDocs] = useState<AttachedFile[]>([]);
  const [tStatus, setTStatus] = useState<'active' | 'inactive'>('active');
  const [tPermAddEntry, setTPermAddEntry] = useState(true);
  const [tPermCreateCategory, setTPermCreateCategory] = useState(true);
  const [tPermDeleteEntry, setTPermDeleteEntry] = useState(false);
  const [createTrustyMsg, setCreateTrustyMsg] = useState('');

  // Category states
  const [categoryName, setCategoryName] = useState('');
  const [entryTypeOptions, setEntryTypeOptions] = useState<string[]>([
    ...ENTRY_TYPES,
  ]);
  const [newDefaultTypeName, setNewDefaultTypeName] = useState('');
  const [categoryDefaultType, setCategoryDefaultType] = useState<string>(
    ENTRY_TYPES[1]
  );
  const [categoryMsg, setCategoryMsg] = useState('');

  // Document states
  const [docTitle, setDocTitle] = useState('');
  const [attachmentTitleInput, setAttachmentTitleInput] = useState('');
  const [docRef, setDocRef] = useState('');
  const [docCategory, setDocCategory] = useState(
    DEFAULT_CATEGORIES[0]?.name || 'General'
  );
  const [linkedName, setLinkedName] = useState('');
  const [docNotes, setDocNotes] = useState('');
  const [attachedFile, setAttachedFile] = useState<AttachedFile | undefined>(
    undefined
  );
  const [docMsg, setDocMsg] = useState('');

  // Beneficiary states
  const [benName, setBenName] = useState('');
  const [benMobile, setBenMobile] = useState('');
  const [benAddress, setBenAddress] = useState('');
  const [benHelpType, setBenHelpType] = useState<string>(HELP_TYPES[0]);
  const [benMsg, setBenMsg] = useState('');
  const [benFilterField, setBenFilterField] =
    useState<BeneficiaryFilterField>('all');
  const [benSearchQuery, setBenSearchQuery] = useState('');

  // Entry states (dynamic string for custom types)
  const [entryType, setEntryType] = useState<string>('Zakat');
  const [customCategory, setCustomCategory] = useState('');
  const selectedCategory = categories.some((c) => c.name === customCategory)
    ? customCategory
    : categories[0]?.name || 'General';
  const activeDocCategory = categories.some((c) => c.name === docCategory)
    ? docCategory
    : categories[0]?.name || 'General';
  const [contributor, setContributor] = useState('');
  const [amount, setAmount] = useState('');
  const [entryDate, setEntryDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [note, setNote] = useState('');
  const [filterType, setFilterType] = useState<string>('All');

  // Password management states
  const [adminNewPassInput, setAdminNewPassInput] = useState('');
  const [adminConfirmPassInput, setAdminConfirmPassInput] = useState('');
  const [adminPassMsg, setAdminPassMsg] = useState('');
  const [adminPassError, setAdminPassError] = useState('');

  const [selectedTrustyPassId, setSelectedTrustyPassId] = useState<
    number | null
  >(null);
  const [trustyNewPassInput, setTrustyNewPassInput] = useState('');
  const [trustyPassMsg, setTrustyPassMsg] = useState('');
  const [trustyPassError, setTrustyPassError] = useState('');

  const [selectedUserPassId, setSelectedUserPassId] = useState<number | null>(
    null
  );
  const [userNewPassInput, setUserNewPassInput] = useState('');
  const [userPassMsg, setUserPassMsg] = useState('');
  const [userPassError, setUserPassError] = useState('');

  // Backup states
  const [backupMsg, setBackupMsg] = useState('');
  const [backupError, setBackupError] = useState('');
  const [exportingBackup, setExportingBackup] = useState(false);

  useEffect(() => {
    setEntryTypeOptions((prev) => {
      const merged = [...prev];
      for (const cat of categories) {
        if (
          cat.defaultType &&
          !merged.some((t) => t.toLowerCase() === cat.defaultType.toLowerCase())
        ) {
          merged.push(cat.defaultType);
        }
      }
      for (const tKey of Object.keys(typeFlows)) {
        if (
          tKey &&
          !merged.some((t) => t.toLowerCase() === tKey.toLowerCase())
        ) {
          merged.push(tKey);
        }
      }
      return merged;
    });
  }, [categories, typeFlows]);

  useEffect(() => {
    if (trusties.length > 0 && selectedTrustyPassId === null) {
      setSelectedTrustyPassId(trusties[0].id);
    } else if (
      selectedTrustyPassId !== null &&
      !trusties.some((t) => t.id === selectedTrustyPassId)
    ) {
      setSelectedTrustyPassId(trusties[0]?.id ?? null);
    }
  }, [trusties, selectedTrustyPassId]);

  useEffect(() => {
    if (users.length > 0 && selectedUserPassId === null) {
      setSelectedUserPassId(users[0].id);
    } else if (
      selectedUserPassId !== null &&
      !users.some((u) => u.id === selectedUserPassId)
    ) {
      setSelectedUserPassId(users[0]?.id ?? null);
    }
  }, [users, selectedUserPassId]);

  useEffect(() => {
    if (!storageReady) return;
    if (role === 'user' && !currentUser) {
      setRole(null);
      setCurrentUserId(null);
    }
    if (role === 'trusty' && !currentTrusty) {
      setRole(null);
      setCurrentTrustyId(null);
    }
  }, [role, currentUser, currentTrusty, storageReady]);

  const fetchLatestApkFromGitHub = useCallback(async (): Promise<boolean> => {
    setCheckingUpdate(true);
    setUpdateStatusMsg('Update check ho raha hai...');
    try {
      const res = await fetch(`${LATEST_RELEASE_JSON_URL}?t=${Date.now()}`, {
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data: GitHubReleaseMeta = await res.json();
      if (data?.apkUrl) {
        const apkUrlStr = String(data.apkUrl);
        const remoteBuild = Number(data.buildNumber || 0);
        const remoteVersion = data.version || `v${remoteBuild || 'latest'}`;

        setLatestReleaseInfo(data);
        setLatestApkUrl(apkUrlStr);

        if (remoteBuild > CURRENT_BUILD_NUMBER) {
          setUpdateAvailable(true);
          setUpdateStatusMsg(`Naya update available hai: ${remoteVersion}`);
          return true;
        } else {
          setUpdateAvailable(false);
          setUpdateStatusMsg(
            `Aapka app latest version (${remoteVersion}) par hai.`
          );
          return false;
        }
      } else {
        setUpdateAvailable(false);
        setUpdateStatusMsg('Abhi tak koi APK release nahi mila.');
        return false;
      }
    } catch (err: any) {
      setUpdateAvailable(false);
      setUpdateStatusMsg(
        `Update check nahi ho paya (${err?.message || 'Internet check karein'}).`
      );
      return false;
    } finally {
      setCheckingUpdate(false);
    }
  }, []);

  useEffect(() => {
    if (role && bottomDrawer === 'account' && accountTab === 'appUpdate') {
      void fetchLatestApkFromGitHub();
    }
  }, [role, bottomDrawer, accountTab, fetchLatestApkFromGitHub]);

  const handleDownloadLater = () => {
    const ver = latestReleaseInfo?.version || 'New';
    setUpdateAvailable(false);
    setUpdateStatusMsg(
      `Update ${ver} baad ke liye skip kiya. Jab chahein check karein.`
    );
  };

  const handleOpenApkDownloadUrl = async (overrideUrl?: string) => {
    const url = (overrideUrl ?? latestApkUrl).trim();
    if (!url) {
      Alert.alert(
        'No APK Link',
        'Abhi latest APK link nahi mila. Check for Update par click karein.'
      );
      return;
    }
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Invalid URL', 'Is APK link ko open nahi kiya ja sakta.');
    }
  };

  const handleCheckForAppUpdate = async () => {
    const hasNewApk = await fetchLatestApkFromGitHub();

    if (hasNewApk && latestReleaseInfo?.apkUrl) {
      const remoteVersion =
        latestReleaseInfo.version || `v${latestReleaseInfo.buildNumber || ''}`;
      const apkUrlStr = String(latestReleaseInfo.apkUrl);

      Alert.alert(
        `Update Available (${remoteVersion})`,
        'AL-IMARAT CHARITABLE TRUST ka naya version aa gaya hai. Abhi download karna chahte hain?',
        [
          {
            text: 'Download Later',
            style: 'cancel',
            onPress: handleDownloadLater,
          },
          {
            text: 'Download Now',
            onPress: () => {
              void handleOpenApkDownloadUrl(apkUrlStr);
            },
          },
        ]
      );
      return;
    }

    try {
      const Updates: any = await import('expo-updates').catch(() => null);
      if (!Updates?.checkForUpdateAsync) {
        return;
      }
      const res = await Updates.checkForUpdateAsync();
      if (res.isAvailable) {
        setUpdateStatusMsg('OTA update mila hai, download ho raha hai...');
        await Updates.fetchUpdateAsync();
        Alert.alert(
          'Update Ready',
          'Naya update download ho gaya hai. Kya aap abhi app restart karna chahte hain?',
          [
            { text: 'Download Later', style: 'cancel' },
            {
              text: 'Restart Now',
              onPress: () => {
                void Updates.reloadAsync();
              },
            },
          ]
        );
      }
    } catch {
      // GitHub APK status already set above
    }
  };

  const handleViewAttachment = async (target: PreviewTarget) => {
    setZoomScale(1);
    setPdfCurrentPage(1);
    setPdfTotalPages(1);

    if (target.attachment.kind === 'pdf') {
      if (!Pdf) {
        Alert.alert(
          'In-App PDF Viewer Unavailable',
          'App ke andar PDF dikhane ke liye react-native-pdf ke saath APK/Dev build zaroori hai.'
        );
        return;
      }
      setPdfLoading(true);
      const localUri = await ensureLocalPdfUri(
        target.attachment.uri,
        target.attachment.name
      );
      setPdfResolvedUri(localUri);
      setPdfLoading(false);
      setPreviewTarget({
        ...target,
        attachment: { ...target.attachment, uri: localUri },
      });
      return;
    }

    setPdfResolvedUri('');
    setPreviewTarget(target);
  };

  const closeAttachmentPreview = () => {
    setZoomScale(1);
    setPdfCurrentPage(1);
    setPdfTotalPages(1);
    setPdfResolvedUri('');
    setPdfLoading(false);
    setPreviewTarget(null);
  };

  const handleZoomIn = () => {
    setZoomScale((prev) => Math.min(4, Number((prev + 0.5).toFixed(2))));
  };

  const handleZoomOut = () => {
    setZoomScale((prev) => Math.max(1, Number((prev - 0.5).toFixed(2))));
  };

  const handleZoomReset = () => {
    setZoomScale(1);
  };

  const handlePdfPageChange = (targetPage: number) => {
    const clamped = Math.max(1, Math.min(pdfTotalPages || 1, targetPage));
    setPdfCurrentPage(clamped);
    if (pdfRef.current && typeof pdfRef.current.setPage === 'function') {
      pdfRef.current.setPage(clamped);
    }
  };

  const handleLogin = () => {
    setLoginError('');
    if (loginTab === 'admin') {
      if (
        loginUsername.trim() === adminCreds.username &&
        loginPassword.trim() === adminCreds.password
      ) {
        setRole('admin');
        setCurrentUserId(null);
        setCurrentTrustyId(null);
        setAccountTab('createUser');
      } else {
        setLoginError('Galat Admin username ya password!');
      }
    } else if (loginTab === 'user') {
      const found = users.find(
        (u) =>
          u.username === loginUsername.trim() &&
          u.password === loginPassword.trim()
      );
      if (!found) {
        setLoginError('Galat User username ya password!');
        return;
      }
      if (found.status !== 'active') {
        setLoginError('Aapka account Inactive hai. Admin se sampark karein.');
        return;
      }
      setCurrentUserId(found.id);
      setCurrentTrustyId(null);
      setRole('user');
      setAccountTab('overview');
    } else {
      const foundTrusty = trusties.find(
        (t) =>
          t.username === loginUsername.trim() &&
          t.password === loginPassword.trim()
      );
      if (!foundTrusty) {
        setLoginError(
          'Galat Trusty username ya password! Admin se access lein.'
        );
        return;
      }
      if (foundTrusty.status !== 'active') {
        setLoginError(
          'Aapka Trusty access Inactive hai. Sirf Admin hi enable kar sakta hai.'
        );
        return;
      }
      setCurrentTrustyId(foundTrusty.id);
      setCurrentUserId(null);
      setRole('trusty');
      setAccountTab('overview');
    }
  };

  const handleAdminUpdateOwnPassword = () => {
    setAdminPassMsg('');
    setAdminPassError('');
    if (role !== 'admin') return;

    const trimmedNew = adminNewPassInput.trim();
    const trimmedConfirm = adminConfirmPassInput.trim();

    if (!trimmedNew || !trimmedConfirm) {
      setAdminPassError('Naya Admin password aur Confirm password bharein.');
      return;
    }
    if (trimmedNew.length < 4) {
      setAdminPassError(
        'Admin password kam se kam 4 characters ka hona chahiye.'
      );
      return;
    }
    if (trimmedNew !== trimmedConfirm) {
      setAdminPassError('New Password aur Confirm Password match nahi kar rahe.');
      return;
    }

    setAdminCreds((prev) => ({ ...prev, password: trimmedNew }));
    setAdminNewPassInput('');
    setAdminConfirmPassInput('');
    setAdminPassMsg('Admin password successfully update ho gaya hai.');
  };

  const handleAdminChangeTrustyPassword = () => {
    setTrustyPassMsg('');
    setTrustyPassError('');
    if (role !== 'admin') return;

    const targetTrusty = trusties.find((t) => t.id === selectedTrustyPassId);
    if (!targetTrusty) {
      setTrustyPassError('Kripya pehle ek Trusty select karein.');
      return;
    }

    const trimmedNew = trustyNewPassInput.trim();
    if (!trimmedNew) {
      setTrustyPassError('Trusty ke liye naya password dalein.');
      return;
    }
    if (trimmedNew.length < 4) {
      setTrustyPassError('Password kam se kam 4 characters ka hona chahiye.');
      return;
    }

    setTrusties((prev) =>
      prev.map((t) =>
        t.id === targetTrusty.id ? { ...t, password: trimmedNew } : t
      )
    );
    setTrustyNewPassInput('');
    setTrustyPassMsg(
      `Trusty "${targetTrusty.fullName}" ka password update ho gaya hai.`
    );
  };

  const handleAdminChangeUserPassword = () => {
    setUserPassMsg('');
    setUserPassError('');
    if (role !== 'admin') return;

    const targetUser = users.find((u) => u.id === selectedUserPassId);
    if (!targetUser) {
      setUserPassError('Kripya pehle ek User select karein.');
      return;
    }

    const trimmedNew = userNewPassInput.trim();
    if (!trimmedNew) {
      setUserPassError('User ke liye naya password dalein.');
      return;
    }
    if (trimmedNew.length < 4) {
      setUserPassError('Password kam se kam 4 characters ka hona chahiye.');
      return;
    }

    setUsers((prev) =>
      prev.map((u) =>
        u.id === targetUser.id ? { ...u, password: trimmedNew } : u
      )
    );
    setUserNewPassInput('');
    setUserPassMsg(
      `User "${targetUser.fullName}" ka password update ho gaya hai.`
    );
  };

  const pickSquarePhoto = async (
    source: 'camera' | 'gallery',
    onSelect: (uri: string) => void
  ) => {
    if (source === 'camera') {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          'Camera Permission Needed',
          'Profile photo lene ke liye camera ki permission dein.'
        );
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.75,
      });
      if (!result.canceled && result.assets[0]) {
        onSelect(result.assets[0].uri);
      }
    } else {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          'Gallery Permission Needed',
          'Profile photo choose karne ke liye gallery ki permission dein.'
        );
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.75,
      });
      if (!result.canceled && result.assets[0]) {
        onSelect(result.assets[0].uri);
      }
    }
  };

  const promptProfilePhoto = (
    title: string,
    onSelect: (uri: string) => void
  ) => {
    Alert.alert(title, 'Profile photo kaise select karna chahte hain?', [
      {
        text: 'Take Photo (Camera)',
        onPress: () => {
          void pickSquarePhoto('camera', onSelect);
        },
      },
      {
        text: 'Choose from Gallery',
        onPress: () => {
          void pickSquarePhoto('gallery', onSelect);
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const addPdfWithTitleToList = async (
    enteredTitle: string,
    onAdd: (file: AttachedFile) => void,
    onClearTitle: () => void
  ) => {
    const result = await DocumentPicker.getDocumentAsync({
      type: 'application/pdf',
      multiple: true,
      copyToCacheDirectory: true,
    });

    if (!result.canceled && result.assets.length > 0) {
      const baseTitle = enteredTitle.trim();
      for (let i = 0; i < result.assets.length; i++) {
        const file = result.assets[i];
        const localUri = await ensureLocalPdfUri(file.uri, file.name);
        const finalTitle = baseTitle
          ? result.assets.length > 1
            ? `${baseTitle} (${i + 1})`
            : baseTitle
          : file.name;

        onAdd({
          kind: 'pdf',
          title: finalTitle,
          name: file.name,
          uri: localUri,
          mimeType: file.mimeType || 'application/pdf',
          size: file.size,
        });
      }
      onClearTitle();
    }
  };

  const confirmRemoveAction = (label: string, onConfirm: () => void) => {
    Alert.alert('Do you want to delete?', `"${label}" ko delete karna hai?`, [
      { text: 'No', style: 'cancel' },
      {
        text: 'Yes',
        style: 'destructive',
        onPress: onConfirm,
      },
    ]);
  };

  const handleCreateUser = () => {
    if (role !== 'admin') return;
    setCreateUserMsg('');
    const trimmedUser = username.trim();
    const combinedName = buildFullName(firstName, middleName, lastName);

    if (!combinedName || !trimmedUser || !password.trim()) {
      Alert.alert(
        'Missing Fields',
        'First Name, Username aur Password bharein.'
      );
      return;
    }
    if (
      users.some((u) => u.username.toLowerCase() === trimmedUser.toLowerCase())
    ) {
      Alert.alert('Duplicate', 'Ye User username pehle se maujood hai.');
      return;
    }

    const newUser: UserAccount = {
      id: Date.now(),
      fullName: combinedName,
      firstName: firstName.trim(),
      middleName: middleName.trim(),
      lastName: lastName.trim(),
      username: trimmedUser,
      password: password.trim(),
      contactNumber: contactNumber.trim(),
      alternateNumber: alternateNumber.trim(),
      email: email.trim(),
      residentialAddress: residentialAddress.trim(),
      panNumber: panNumber.trim().toUpperCase(),
      aadhaarNumber: aadhaarNumber.trim(),
      bloodGroup: bloodGroup.trim(),
      profilePhotoUri,
      userDocuments: userPdfDocs,
      status,
      permissions: {
        canAddEntry: permAddEntry,
        canCreateCategory: permCreateCategory,
        canDeleteEntry: permDeleteEntry,
      },
    };

    setUsers((prev) => [newUser, ...prev]);
    setFirstName('');
    setMiddleName('');
    setLastName('');
    setUsername('');
    setPassword('');
    setContactNumber('');
    setAlternateNumber('');
    setEmail('');
    setResidentialAddress('');
    setPanNumber('');
    setAadhaarNumber('');
    setBloodGroup(BLOOD_GROUPS[0]);
    setProfilePhotoUri(undefined);
    setUserDocTitleInput('');
    setUserPdfDocs([]);
    setStatus('active');
    setPermAddEntry(true);
    setPermCreateCategory(false);
    setPermDeleteEntry(false);
    setCreateUserMsg(`User "${newUser.fullName}" details ke saath save ho gaya.`);
  };

  const handleCreateTrusty = () => {
    if (role !== 'admin') {
      Alert.alert(
        'Admin Only',
        'Trusty account aur login access sirf Admin hi bana sakta hai.'
      );
      return;
    }
    setCreateTrustyMsg('');
    const trimmedUser = tUsername.trim();
    const combinedName = buildFullName(tFirstName, tMiddleName, tLastName);

    if (!combinedName || !trimmedUser || !tPassword.trim()) {
      Alert.alert(
        'Missing Fields',
        'Trusty ka First Name, Username aur Password bharein.'
      );
      return;
    }
    if (
      trusties.some(
        (t) => t.username.toLowerCase() === trimmedUser.toLowerCase()
      )
    ) {
      Alert.alert('Duplicate', 'Ye Trusty username pehle se maujood hai.');
      return;
    }

    const newTrusty: TrustyAccount = {
      id: Date.now(),
      fullName: combinedName,
      firstName: tFirstName.trim(),
      middleName: tMiddleName.trim(),
      lastName: tLastName.trim(),
      username: trimmedUser,
      password: tPassword.trim(),
      contactNumber: tContactNumber.trim(),
      alternateNumber: tAlternateNumber.trim(),
      email: tEmail.trim(),
      residentialAddress: tResidentialAddress.trim(),
      panNumber: tPanNumber.trim().toUpperCase(),
      aadhaarNumber: tAadhaarNumber.trim(),
      bloodGroup: tBloodGroup.trim(),
      profilePhotoUri: tProfilePhotoUri,
      userDocuments: trustyPdfDocs,
      status: tStatus,
      permissions: {
        canAddEntry: tPermAddEntry,
        canCreateCategory: tPermCreateCategory,
        canDeleteEntry: tPermDeleteEntry,
      },
    };

    setTrusties((prev) => [newTrusty, ...prev]);
    setTFirstName('');
    setTMiddleName('');
    setTLastName('');
    setTUsername('');
    setTPassword('');
    setTContactNumber('');
    setTAlternateNumber('');
    setTEmail('');
    setTResidentialAddress('');
    setTPanNumber('');
    setTAadhaarNumber('');
    setTBloodGroup(BLOOD_GROUPS[0]);
    setTProfilePhotoUri(undefined);
    setTrustyDocTitleInput('');
    setTrustyPdfDocs([]);
    setTStatus('active');
    setTPermAddEntry(true);
    setTPermCreateCategory(true);
    setTPermDeleteEntry(false);
    setCreateTrustyMsg(
      `Trusty "${newTrusty.fullName}" details aur permissions ke saath save ho gaya.`
    );
  };

  const toggleUserPermission = (
    userId: number,
    key: keyof UserPermissions
  ) => {
    setUsers((prev) =>
      prev.map((u) =>
        u.id === userId
          ? {
              ...u,
              permissions: {
                ...u.permissions,
                [key]: !u.permissions[key],
              },
            }
          : u
      )
    );
  };

  const toggleTrustyPermission = (
    trustyId: number,
    key: keyof UserPermissions
  ) => {
    if (role !== 'admin') return;
    setTrusties((prev) =>
      prev.map((t) =>
        t.id === trustyId
          ? {
              ...t,
              permissions: {
                ...t.permissions,
                [key]: !t.permissions[key],
              },
            }
          : t
      )
    );
  };

  const toggleUserStatus = (id: number) => {
    setUsers((prev) =>
      prev.map((u) =>
        u.id === id
          ? { ...u, status: u.status === 'active' ? 'inactive' : 'active' }
          : u
      )
    );
  };

  const deleteUser = (id: number) => {
    setUsers((prev) => prev.filter((u) => u.id !== id));
    setSelectedPersonDetail((prev) =>
      prev?.profile.id === id ? null : prev
    );
  };

  const toggleTrustyStatus = (id: number) => {
    if (role !== 'admin') return;
    setTrusties((prev) =>
      prev.map((t) =>
        t.id === id
          ? { ...t, status: t.status === 'active' ? 'inactive' : 'active' }
          : t
      )
    );
  };

  const deleteTrusty = (id: number) => {
    if (role !== 'admin') return;
    setTrusties((prev) => prev.filter((t) => t.id !== id));
    setSelectedPersonDetail((prev) =>
      prev?.profile.id === id ? null : prev
    );
  };

  const removePersonPdfAtIndex = (
    roleLabel: 'User' | 'Trusty',
    personId: number,
    index: number
  ) => {
    if (roleLabel === 'User') {
      setUsers((prev) =>
        prev.map((u) =>
          u.id === personId
            ? {
                ...u,
                userDocuments: u.userDocuments.filter((_, idx) => idx !== index),
              }
            : u
        )
      );
    } else {
      setTrusties((prev) =>
        prev.map((t) =>
          t.id === personId
            ? {
                ...t,
                userDocuments: t.userDocuments.filter((_, idx) => idx !== index),
              }
            : t
        )
      );
    }
    setSelectedPersonDetail((prev) =>
      prev && prev.profile.id === personId
        ? {
            ...prev,
            profile: {
              ...prev.profile,
              userDocuments: prev.profile.userDocuments.filter(
                (_, idx) => idx !== index
              ),
            },
          }
        : prev
    );
  };

  const handleAddDefaultType = () => {
    if (!canCreateCategory) {
      Alert.alert(
        'Permission Denied',
        'Default Type add karne ki permission nahi hai.'
      );
      return;
    }
    const trimmed = newDefaultTypeName.trim();
    if (!trimmed) {
      Alert.alert('Missing Type', 'Naya Default Type name likhein.');
      return;
    }
    if (
      entryTypeOptions.some((t) => t.toLowerCase() === trimmed.toLowerCase())
    ) {
      Alert.alert('Duplicate', 'Ye Default Type pehle se maujood hai.');
      return;
    }

    Alert.alert(
      'Do u want to add?',
      `"${trimmed}" (${newTypeFlow === 'in' ? 'IN' : 'OUT'}) ko Default Type mein add karna hai?`,
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Yes',
          onPress: () => {
            setEntryTypeOptions((prev) => [...prev, trimmed]);
            setTypeFlows((prev) => ({ ...prev, [trimmed]: newTypeFlow }));
            setCategoryDefaultType(trimmed);
            setEntryType(trimmed);
            setNewDefaultTypeName('');
            setCategoryMsg(
              `Default Type "${trimmed}" (${newTypeFlow === 'in' ? 'IN ↓' : 'OUT ↑'}) add ho gayi.`
            );
          },
        },
      ]
    );
  };

  const handleDeleteDefaultType = (typeToRemove: string) => {
    if (!canCreateCategory) {
      Alert.alert(
        'Permission Denied',
        'Default Type delete karne ki permission nahi hai.'
      );
      return;
    }
    if (entryTypeOptions.length <= 1) {
      Alert.alert('Required', 'Kam se kam ek Default Type honi chahiye.');
      return;
    }

    Alert.alert(
      'Do u want to delete?',
      `Default Type "${typeToRemove}" ko delete karna hai?`,
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Yes',
          style: 'destructive',
          onPress: () => {
            setEntryTypeOptions((prev) => {
              const remaining = prev.filter((t) => t !== typeToRemove);
              if (categoryDefaultType === typeToRemove) {
                setCategoryDefaultType(remaining[0] || 'Chanda');
              }
              if (entryType === typeToRemove) {
                setEntryType(remaining[0] || 'Zakat');
              }
              if (filterType === typeToRemove) {
                setFilterType('All');
              }
              return remaining;
            });
            setTypeFlows((prev) => {
              const next = { ...prev };
              delete next[typeToRemove];
              return next;
            });
            setCategoryMsg(`Default Type "${typeToRemove}" delete ho gayi.`);
          },
        },
      ]
    );
  };

  const handleCreateCategory = () => {
    if (!canCreateCategory) {
      Alert.alert('Permission Denied', 'Create Category ki permission nahi hai.');
      return;
    }
    const trimmed = categoryName.trim();
    if (!trimmed) return;
    if (categories.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
      Alert.alert('Duplicate', 'Ye category pehle se maujood hai.');
      return;
    }

    const chosenType = categoryDefaultType || entryTypeOptions[0] || 'Chanda';
    const newCat: CategoryItem = {
      id: Date.now(),
      name: trimmed,
      defaultType: chosenType,
    };
    setCategories((prev) => [...prev, newCat]);
    setCustomCategory(trimmed);
    setDocCategory(trimmed);
    setEntryType(chosenType);
    setCategoryName('');
    setCategoryMsg(`Category "${trimmed}" add ho gayi.`);
  };

  const deleteCategory = (cat: CategoryItem) => {
    if (!canCreateCategory) return;
    if (categories.length <= 1) {
      Alert.alert('Required', 'Kam se kam ek category honi chahiye.');
      return;
    }
    Alert.alert(
      'Do u want to remove?',
      `"${cat.name}" category ko remove karna hai?`,
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Yes',
          style: 'destructive',
          onPress: () => {
            setCategories((prev) => prev.filter((c) => c.id !== cat.id));
            setCategoryMsg(`Category "${cat.name}" remove ho gayi.`);
          },
        },
      ]
    );
  };

  const handleAddBeneficiary = () => {
    setBenMsg('');
    if (!benName.trim() || !benMobile.trim() || !benAddress.trim()) {
      Alert.alert(
        'Missing Info',
        'Name, Mobile Number aur Resident Address bharein.'
      );
      return;
    }

    const newBen: BeneficiaryRecord = {
      id: Date.now(),
      name: benName.trim(),
      mobileNumber: benMobile.trim(),
      residentAddress: benAddress.trim(),
      helpType: benHelpType.trim() || 'Ration',
    };

    setBeneficiaries((prev) => [newBen, ...prev]);
    setBenName('');
    setBenMobile('');
    setBenAddress('');
    setBenHelpType(HELP_TYPES[0]);
    setBenMsg(`Beneficiary "${newBen.name}" add ho gaya.`);
  };

  const confirmDeleteBeneficiary = (ben: BeneficiaryRecord) => {
    Alert.alert(
      'Do you want to delete?',
      `"${ben.name}" ko list se delete karna hai?`,
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Yes',
          style: 'destructive',
          onPress: () =>
            setBeneficiaries((prev) =>
              prev.filter((item) => item.id !== ben.id)
            ),
        },
      ]
    );
  };

  const resolveAttachmentTitle = (fallbackFileName: string): string => {
    const custom = attachmentTitleInput.trim() || docTitle.trim();
    return custom || fallbackFileName;
  };

  const pickFromCamera = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        'Camera Permission Needed',
        'Photo lene ke liye camera ki permission dein.'
      );
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });

    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];
      const rawName = asset.fileName || `camera_${Date.now()}.jpg`;
      const finalTitle = resolveAttachmentTitle(rawName);
      setAttachedFile({
        kind: 'image',
        title: finalTitle,
        name: rawName,
        uri: asset.uri,
        mimeType: asset.mimeType || 'image/jpeg',
        size: asset.fileSize,
      });
      if (!docTitle.trim()) {
        setDocTitle(finalTitle);
      }
      setAttachmentTitleInput('');
    }
  };

  const pickFromGallery = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        'Gallery Permission Needed',
        'Gallery se image choose karne ke liye permission dein.'
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });

    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];
      const rawName = asset.fileName || `gallery_${Date.now()}.jpg`;
      const finalTitle = resolveAttachmentTitle(rawName);
      setAttachedFile({
        kind: 'image',
        title: finalTitle,
        name: rawName,
        uri: asset.uri,
        mimeType: asset.mimeType || 'image/jpeg',
        size: asset.fileSize,
      });
      if (!docTitle.trim()) {
        setDocTitle(finalTitle);
      }
      setAttachmentTitleInput('');
    }
  };

  const handlePickImage = () => {
    Alert.alert('Upload Image', 'Aap photo kaise add karna chahte hain?', [
      {
        text: 'Take Photo (Camera)',
        onPress: () => {
          void pickFromCamera();
        },
      },
      {
        text: 'Choose from Gallery',
        onPress: () => {
          void pickFromGallery();
        },
      },
      {
        text: 'Cancel',
        style: 'cancel',
      },
    ]);
  };

  const handlePickPdf = async () => {
    const result = await DocumentPicker.getDocumentAsync({
      type: 'application/pdf',
      copyToCacheDirectory: true,
    });

    if (!result.canceled && result.assets[0]) {
      const file = result.assets[0];
      const localUri = await ensureLocalPdfUri(file.uri, file.name);
      const finalTitle = resolveAttachmentTitle(file.name);
      setAttachedFile({
        kind: 'pdf',
        title: finalTitle,
        name: file.name,
        uri: localUri,
        mimeType: file.mimeType || 'application/pdf',
        size: file.size,
      });
      if (!docTitle.trim()) {
        setDocTitle(finalTitle);
      }
      setAttachmentTitleInput('');
    }
  };

  const handleAddDocument = () => {
    setDocMsg('');
    const chosenTitle =
      attachmentTitleInput.trim() ||
      docTitle.trim() ||
      (attachedFile ? getFileDisplayTitle(attachedFile) : '');

    if (!chosenTitle && !attachedFile) {
      Alert.alert(
        'Missing Info',
        'Document title likhein ya Camera/Gallery/PDF attach karein.'
      );
      return;
    }

    const actorName =
      role === 'admin'
        ? 'Admin'
        : role === 'trusty'
        ? `Trusty: ${currentTrusty?.fullName || ''}`
        : currentUser?.fullName || 'User';

    const finalTitle =
      chosenTitle || attachedFile?.name || 'Attached Document';

    const { dateStr, timeStr } = getFormattedNow();

    const newDoc: DocumentRecord = {
      id: Date.now(),
      docTitle: finalTitle,
      docRef:
        docRef.trim() ||
        `DOC-${String(documents.length + 1).padStart(3, '0')}`,
      category: activeDocCategory,
      linkedName: linkedName.trim() || 'General',
      date: dateStr,
      uploadTime: timeStr,
      notes: docNotes.trim(),
      addedBy: actorName,
      attachment: attachedFile
        ? { ...attachedFile, title: finalTitle }
        : undefined,
    };

    setDocuments((prev) => [newDoc, ...prev]);
    setDocTitle('');
    setAttachmentTitleInput('');
    setDocRef('');
    setLinkedName('');
    setDocNotes('');
    setAttachedFile(undefined);
    setDocMsg(`Document "${newDoc.docTitle}" (${timeStr}) save ho gaya.`);
  };

  const deleteDocument = (id: number) => {
    setDocuments((prev) => prev.filter((d) => d.id !== id));
    closeAttachmentPreview();
  };

  const confirmDeleteDocument = (doc: DocumentRecord) => {
    Alert.alert(
      'Do you want to delete?',
      `"${doc.docTitle}" ko delete karna hai?`,
      [
        {
          text: 'No',
          style: 'cancel',
        },
        {
          text: 'Yes',
          style: 'destructive',
          onPress: () => deleteDocument(doc.id),
        },
      ]
    );
  };

  const handleAddEntry = () => {
    if (!canAddEntry) {
      Alert.alert('Permission Denied', 'Entry add karne ki permission nahi hai.');
      return;
    }
    const numericAmount = Number(amount);
    if (!numericAmount || numericAmount <= 0) {
      Alert.alert('Invalid Amount', 'Sahi amount dalein.');
      return;
    }

    const actorName =
      role === 'admin'
        ? 'Admin'
        : role === 'trusty'
        ? `Trusty: ${currentTrusty?.fullName || ''}`
        : currentUser?.fullName || 'User';

    const nextReceiptNum =
      entries.reduce((max, item) => {
        const match = item.receiptNo.match(/^NR-(\d+)$/);
        const num = match ? Number(match[1]) : 0;
        return num > max ? num : max;
      }, 0) + 1;
    const receiptCode = `NR-${nextReceiptNum}`;

    const { dateStr, timeStr } = getFormattedNow();
    const resolvedFlow = getFlowForType(entryType, typeFlows);

    const newEntry: ContributionEntry = {
      id: Date.now(),
      receiptNo: receiptCode,
      entryType,
      flowDirection: resolvedFlow,
      category: selectedCategory,
      contributor: contributor.trim() || 'Anonymous',
      amount: numericAmount,
      date: entryDate.trim() || dateStr,
      entryTime: timeStr,
      note: note.trim(),
      createdBy: actorName,
    };

    setEntries((prev) => [newEntry, ...prev]);
    setContributor('');
    setAmount('');
    setNote('');
  };

  const deleteEntry = (id: number) => {
    if (!canDeleteEntry) {
      Alert.alert('Permission Denied', 'Entry delete karne ki permission nahi hai.');
      return;
    }
    setEntries((prev) => prev.filter((item) => item.id !== id));
  };

  const confirmDeleteEntry = (entry: ContributionEntry) => {
    if (!canDeleteEntry) {
      Alert.alert('Permission Denied', 'Entry delete karne ki permission nahi hai.');
      return;
    }
    Alert.alert(
      'Do you want to delete?',
      `Receipt "${entry.receiptNo}" (${entry.contributor} - ₹${entry.amount}) ko delete karna hai?`,
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Yes',
          style: 'destructive',
          onPress: () => {
            deleteEntry(entry.id);
            setSelectedReceipt((prev) => (prev?.id === entry.id ? null : prev));
          },
        },
      ]
    );
  };

  const performLogout = () => {
    if (role && myChatId) {
      const offlineIso = new Date().toISOString();
      setPresenceMap((prev) => ({
        ...prev,
        [myChatKey]: { isOnline: false, lastSeenAt: offlineIso },
      }));
    }
    setRole(null);
    setCurrentUserId(null);
    setCurrentTrustyId(null);
    setSelectedPeerKey(null);
    setChatWindowOpen(false);
    setChatSubTab('user');
    setNewGroupName('');
    setSelectedGroupMemberKeys([]);
    setBottomDrawer(null);
    setChatDraft('');
    setChatImageDraft(null);
    setChatAudioDraft(null);
    setIsRecordingVoice(false);
    setSelectedReceipt(null);
    setSelectedPersonDetail(null);
    closeAttachmentPreview();
    setLoginUsername('');
    setLoginPassword('');
    setLoginError('');
    setCreateUserMsg('');
    setCreateTrustyMsg('');
    setCategoryMsg('');
    setNewDefaultTypeName('');
    setDocMsg('');
    setBenMsg('');
    setBenSearchQuery('');
    setBenFilterField('all');
    setAttachmentTitleInput('');
    setAttachedFile(undefined);
    setProfilePhotoUri(undefined);
    setUserDocTitleInput('');
    setUserPdfDocs([]);
    setTProfilePhotoUri(undefined);
    setTrustyDocTitleInput('');
    setTrustyPdfDocs([]);
    setAdminNewPassInput('');
    setAdminConfirmPassInput('');
    setAdminPassMsg('');
    setAdminPassError('');
    setTrustyNewPassInput('');
    setTrustyPassMsg('');
    setTrustyPassError('');
    setUserNewPassInput('');
    setUserPassMsg('');
    setUserPassError('');
    setBackupMsg('');
    setBackupError('');
    setUpdateStatusMsg('');
    setUpdateAvailable(false);
  };

  const handleLogout = () => {
    Alert.alert('Logout', 'Kya aap logout karna chahte hain?', [
      { text: 'No', style: 'cancel' },
      { text: 'Yes', style: 'destructive', onPress: performLogout },
    ]);
  };

  const toggleBottomDrawer = (mode: Exclude<BottomDrawerMode, null>) => {
    if (mode === 'category' && !canCreateCategory) {
      Alert.alert(
        'Permission Denied',
        'Aapke account ko Create Category ki permission nahi hai.'
      );
      return;
    }
    setBottomDrawer((prev) => (prev === mode ? null : mode));
  };

  if (checkingNet || hasInternet === null || !storageReady) {
    return (
      <View
        style={[
          styles.offlinePage,
          { paddingTop: topInset + 20, paddingBottom: bottomInset + 20 },
        ]}
      >
        <StatusBar style="light" />
        <ActivityIndicator size="large" color="#f4d35e" />
        <Text style={styles.offlineTitle}>
          {!storageReady
            ? 'Loading Saved Data...'
            : 'Internet Connection Check...'}
        </Text>
      </View>
    );
  }

  if (!hasInternet) {
    return (
      <View
        style={[
          styles.offlinePage,
          { paddingTop: topInset + 20, paddingBottom: bottomInset + 20 },
        ]}
      >
        <StatusBar style="light" />
        <View style={styles.offlineCard}>
          <Text style={styles.bismillahText}>
            بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
          </Text>
          <Text style={styles.offlineHeading}>Internet Required</Text>
          <Text style={styles.offlineDesc}>
            Ye app sirf internet connection hone par open hogi. Kripya Wi-Fi ya
            Mobile Data on karein.
          </Text>
          <TouchableOpacity
            style={styles.retryBtn}
            onPress={() => {
              void verifyInternet();
            }}
          >
            <Text style={styles.retryBtnText}>Retry Connection</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // Dynamic summary & balance calculation based on entryTypeOptions + typeFlows
  const totalIn = entries
    .filter(
      (e) =>
        (e.flowDirection || getFlowForType(e.entryType, typeFlows)) === 'in'
    )
    .reduce((s, e) => s + e.amount, 0);

  const totalOut = entries
    .filter(
      (e) =>
        (e.flowDirection || getFlowForType(e.entryType, typeFlows)) === 'out'
    )
    .reduce((s, e) => s + e.amount, 0);

  const availableBalance = totalIn - totalOut;

  const summaryByType = entryTypeOptions.map((typeName) => {
    const flow = getFlowForType(typeName, typeFlows);
    const total = entries
      .filter((e) => e.entryType === typeName)
      .reduce((sum, e) => sum + e.amount, 0);
    return { typeName, flow, total };
  });

  const filteredEntries =
    filterType === 'All'
      ? entries
      : entries.filter((e) => e.entryType === filterType);

  const normalizedBenSearch = benSearchQuery.trim().toLowerCase();
  const filteredBeneficiaries = !normalizedBenSearch
    ? beneficiaries
    : beneficiaries.filter((b) => {
        if (benFilterField === 'all') {
          return (
            b.name.toLowerCase().includes(normalizedBenSearch) ||
            b.mobileNumber.toLowerCase().includes(normalizedBenSearch) ||
            b.residentAddress.toLowerCase().includes(normalizedBenSearch) ||
            b.helpType.toLowerCase().includes(normalizedBenSearch)
          );
        }
        return b[benFilterField].toLowerCase().includes(normalizedBenSearch);
      });

  const activeFilterOption =
    BENEFICIARY_FILTER_OPTIONS.find((opt) => opt.key === benFilterField) ||
    BENEFICIARY_FILTER_OPTIONS[0];

  const activeProfile: PersonProfileBase | null =
    role === 'user' ? currentUser : role === 'trusty' ? currentTrusty : null;

  const actorMatchName =
    role === 'trusty'
      ? `Trusty: ${currentTrusty?.fullName || ''}`
      : currentUser?.fullName || '';

  const myEntries =
    role === 'user' || role === 'trusty'
      ? entries.filter((e) => e.createdBy === actorMatchName)
      : entries;

  const myDocuments =
    role === 'user' || role === 'trusty'
      ? documents.filter((d) => d.addedBy === actorMatchName)
      : documents;

  const myEntriesCreditTotal = myEntries
    .filter(
      (e) =>
        (e.flowDirection || getFlowForType(e.entryType, typeFlows)) === 'in'
    )
    .reduce((sum, e) => sum + e.amount, 0);

  const myEntriesExpenseTotal = myEntries
    .filter(
      (e) =>
        (e.flowDirection || getFlowForType(e.entryType, typeFlows)) === 'out'
    )
    .reduce((sum, e) => sum + e.amount, 0);

  const selectedTrustyForPass =
    trusties.find((t) => t.id === selectedTrustyPassId) || null;
  const selectedUserForPass =
    users.find((u) => u.id === selectedUserPassId) || null;

  const handleExportJsonBackup = async () => {
    setBackupMsg('');
    setBackupError('');
    setExportingBackup(true);

    try {
      const payload = {
        appName: 'AL-IMARAT CHARITABLE TRUST (NoorLedger)',
        exportedAt: new Date().toISOString(),
        exportedBy:
          role === 'admin'
            ? 'Admin'
            : role === 'trusty'
            ? `Trusty: ${currentTrusty?.fullName || ''}`
            : currentUser?.fullName || 'User',
        counts: {
          users: users.length,
          trusties: trusties.length,
          categories: categories.length,
          entries: entries.length,
          documents: documents.length,
          beneficiaries: beneficiaries.length,
          chatMessages: chatMessages.length,
          chatGroups: chatGroups.length,
        },
        data: {
          adminCreds,
          users,
          trusties,
          categories,
          entries,
          documents,
          beneficiaries,
          chatMessages,
          chatGroups,
          presenceMap,
          typeFlows,
        },
      };

      const jsonText = JSON.stringify(payload, null, 2);
      const stamp = new Date()
        .toISOString()
        .replace(/[:.]/g, '-')
        .slice(0, 19);
      const fileName = `NoorLedger_Backup_${stamp}.json`;

      if (Platform.OS === 'android' && FileSystem.StorageAccessFramework) {
        try {
          const permissions =
            await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
          if (permissions.granted && permissions.directoryUri) {
            const createdUri =
              await FileSystem.StorageAccessFramework.createFileAsync(
                permissions.directoryUri,
                fileName,
                'application/json'
              );
            await FileSystem.writeAsStringAsync(createdUri, jsonText, {
              encoding: FileSystem.EncodingType.UTF8,
            });
            setBackupMsg(
              `JSON backup local storage mein save ho gaya: ${fileName}`
            );
            Alert.alert(
              'Backup Exported',
              `"${fileName}" local storage mein save ho gaya hai.`
            );
            return;
          }
        } catch {
          // Folder chooser cancel/fail hone par neeche app storage fallback chalega
        }
      }

      const baseDir = FileSystem.documentDirectory || FileSystem.cacheDirectory;
      if (!baseDir) {
        setBackupError('Device storage directory available nahi hai.');
        return;
      }

      const backupFolder = `${baseDir}Backups/`;
      await FileSystem.makeDirectoryAsync(backupFolder, {
        intermediates: true,
      });
      const destinationUri = `${backupFolder}${fileName}`;
      await FileSystem.writeAsStringAsync(destinationUri, jsonText, {
        encoding: FileSystem.EncodingType.UTF8,
      });

      setBackupMsg(`JSON backup save ho gaya: ${fileName}`);
      Alert.alert(
        'Backup Exported',
        `"${fileName}" app storage ke Backups folder mein save ho gaya hai.`
      );
    } catch {
      setBackupError(
        'JSON backup export nahi ho paya. Kripya dubara try karein.'
      );
    } finally {
      setExportingBackup(false);
    }
  };

  const baseViewerWidth = Math.max(260, screenWidth - 32);
  const baseViewerHeight = Math.max(260, screenHeight - 280);
  const drawerBottomOffset = bottomInset + bottomBarHeight + 8;

  const isImagePreviewOpen = Boolean(
    previewTarget && previewTarget.attachment.kind === 'image'
  );
  const isPdfPreviewOpen = Boolean(
    previewTarget && previewTarget.attachment.kind === 'pdf' && Pdf
  );

  const selectedEntryFlow = getFlowForType(entryType, typeFlows);

  return (
    <View style={styles.page}>
      <StatusBar style="light" />

      {/* Top Header */}
      <View style={[styles.header, { paddingTop: topInset + 10 }]}>
        <View style={{ flex: 1, paddingRight: 8 }}>
          <Text style={styles.brand} numberOfLines={1}>
            ☪ AL-IMARAT CHARITABLE TRUST
          </Text>
          <Text style={styles.subBrand} numberOfLines={1}>
            Zakat • Chanda • Docs ({documents.length}) • Ben (
            {beneficiaries.length}) • Chat ({totalUnreadChats} unread)
          </Text>
        </View>
        {role && (
          <View style={styles.navRight}>
            <Text style={styles.roleBadge} numberOfLines={1}>
              {role === 'admin'
                ? 'Admin'
                : role === 'trusty'
                ? `Trusty: ${currentTrusty?.fullName}`
                : currentUser?.fullName}
            </Text>
            <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
              <Text style={styles.logoutText}>Logout</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* Login Screen */}
      {!role ? (
        <ScrollView
          contentContainerStyle={[
            styles.authContainer,
            { paddingBottom: bottomInset + 120 },
          ]}
        >
          <View style={styles.loginIconWrapper}>
            <Image
              source={require('./assets/icon.png')}
              style={styles.loginTopIcon}
              resizeMode="contain"
            />
          </View>

          <View style={styles.card}>
            <View style={styles.bismillahBox}>
              <Text style={styles.bismillahText}>
                بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
              </Text>
            </View>

            <View style={styles.tabRow}>
              <TouchableOpacity
                style={[
                  styles.tabBtn,
                  loginTab === 'admin' && styles.tabBtnActive,
                ]}
                onPress={() => {
                  setLoginTab('admin');
                  setLoginError('');
                }}
              >
                <Text
                  style={[
                    styles.tabText,
                    loginTab === 'admin' && styles.tabTextActive,
                  ]}
                >
                  Admin Login
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.tabBtn,
                  loginTab === 'user' && styles.tabBtnActive,
                ]}
                onPress={() => {
                  setLoginTab('user');
                  setLoginError('');
                }}
              >
                <Text
                  style={[
                    styles.tabText,
                    loginTab === 'user' && styles.tabTextActive,
                  ]}
                >
                  User Login
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.tabBtn,
                  loginTab === 'trusty' && styles.tabBtnActive,
                ]}
                onPress={() => {
                  setLoginTab('trusty');
                  setLoginError('');
                }}
              >
                <Text
                  style={[
                    styles.tabText,
                    loginTab === 'trusty' && styles.tabTextActive,
                  ]}
                >
                  Trusty Login
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.cardBody}>
              {loginError ? (
                <Text style={styles.errorText}>{loginError}</Text>
              ) : null}

              <Text style={styles.label}>
                {loginTab === 'admin'
                  ? 'Admin Username'
                  : loginTab === 'trusty'
                  ? 'Trusty Username'
                  : 'User Username'}
              </Text>
              <TextInput
                style={styles.input}
                value={loginUsername}
                onChangeText={setLoginUsername}
                placeholder={loginTab === 'admin' ? 'admin' : ''}
                autoCapitalize="none"
              />

              <Text style={styles.label}>
                {loginTab === 'admin'
                  ? 'Admin Password'
                  : loginTab === 'trusty'
                  ? 'Trusty Password'
                  : 'User Password'}
              </Text>
              <TextInput
                style={styles.input}
                value={loginPassword}
                onChangeText={setLoginPassword}
                placeholder=""
                secureTextEntry
              />

              <TouchableOpacity style={styles.primaryBtn} onPress={handleLogin}>
                <Text style={styles.primaryBtnText}>
                  {loginTab === 'admin'
                    ? 'Login as Admin'
                    : loginTab === 'trusty'
                    ? 'Login to Trusty Panel'
                    : 'Login to User Panel'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      ) : (
        <ScrollView
          style={styles.scrollBody}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: bottomInset + bottomBarHeight + 24 },
          ]}
        >
          {/* Dynamic Summary Boxes with IN/OUT Arrow */}
          <View style={styles.summaryRow}>
            {summaryByType.map(({ typeName, flow, total }) => (
              <View key={typeName} style={styles.summaryBox}>
                <View style={styles.summaryHeaderRow}>
                  <Text style={styles.summaryLabel} numberOfLines={1}>
                    {typeName}
                  </Text>
                  <Text
                    style={[
                      styles.flowArrowBadge,
                      flow === 'out' ? styles.flowOutText : styles.flowInText,
                    ]}
                  >
                    {flow === 'out' ? '↑ OUT' : '↓ IN'}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.summaryVal,
                    flow === 'out' && { color: '#b91c1c' },
                  ]}
                >
                  ₹{total}
                </Text>
              </View>
            ))}
            <View style={[styles.summaryBox, styles.balanceBox]}>
              <Text style={[styles.summaryLabel, { color: '#fefae0' }]}>
                Balance
              </Text>
              <Text style={[styles.summaryVal, { color: '#f4d35e' }]}>
                ₹{availableBalance}
              </Text>
            </View>
          </View>

          {/* Add Entry Card */}
          <View style={styles.card}>
            <View style={styles.cardBody}>
              <Text style={styles.sectionTitle}>Add Entry</Text>

              {!canAddEntry ? (
                <Text style={styles.warnText}>
                  Aapke account mein entry add karne ki permission off hai. Admin
                  se permission enable karwayein.
                </Text>
              ) : (
                <>
                  <Text style={styles.label}>Type</Text>
                  <View style={styles.chipRow}>
                    {entryTypeOptions.map((t) => {
                      const flow = getFlowForType(t, typeFlows);
                      return (
                        <TouchableOpacity
                          key={t}
                          style={[
                            styles.choiceChip,
                            entryType === t && styles.choiceChipActive,
                          ]}
                          onPress={() => setEntryType(t)}
                        >
                          <Text
                            style={[
                              styles.choiceChipText,
                              entryType === t && styles.choiceChipTextActive,
                            ]}
                          >
                            {flow === 'out' ? '↑ ' : '↓ '}
                            {t}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <Text style={styles.label}>Category</Text>
                  <View style={styles.chipRow}>
                    {categories.map((c) => (
                      <TouchableOpacity
                        key={c.id}
                        style={[
                          styles.choiceChip,
                          selectedCategory === c.name &&
                            styles.choiceChipActive,
                        ]}
                        onPress={() => setCustomCategory(c.name)}
                      >
                        <Text
                          style={[
                            styles.choiceChipText,
                            selectedCategory === c.name &&
                              styles.choiceChipTextActive,
                          ]}
                        >
                          {c.name}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  <Text style={styles.label}>
                    {selectedEntryFlow === 'out'
                      ? 'Recipient / Purpose'
                      : 'Donor Name'}
                  </Text>
                  <TextInput
                    style={styles.input}
                    value={contributor}
                    onChangeText={setContributor}
                    placeholder={
                      selectedEntryFlow === 'out'
                        ? 'Ration / Medical'
                        : 'Contributor name'
                    }
                  />

                  <Text style={styles.label}>Amount (₹)</Text>
                  <TextInput
                    style={styles.input}
                    value={amount}
                    onChangeText={setAmount}
                    placeholder="5000"
                    keyboardType="numeric"
                  />

                  <Text style={styles.label}>Date</Text>
                  <TextInput
                    style={styles.input}
                    value={entryDate}
                    onChangeText={setEntryDate}
                    placeholder="YYYY-MM-DD"
                  />

                  <Text style={styles.label}>Note</Text>
                  <TextInput
                    style={styles.input}
                    value={note}
                    onChangeText={setNote}
                    placeholder="Optional note"
                  />

                  <TouchableOpacity
                    style={styles.primaryBtn}
                    onPress={handleAddEntry}
                  >
                    <Text style={styles.primaryBtnText}>
                      + Save {entryType} (
                      {selectedEntryFlow === 'out' ? '↑ OUT' : '↓ IN'})
                    </Text>
                  </TouchableOpacity>
                </>
              )}
            </View>
          </View>

          {/* Records List */}
          <View style={styles.card}>
            <View style={styles.cardBody}>
              <Text style={styles.sectionTitle}>
                Records ({filteredEntries.length})
              </Text>

              <View style={styles.chipRow}>
                {['All', ...entryTypeOptions].map((f) => (
                  <TouchableOpacity
                    key={f}
                    style={[
                      styles.choiceChip,
                      filterType === f && styles.choiceChipActive,
                    ]}
                    onPress={() => setFilterType(f)}
                  >
                    <Text
                      style={[
                        styles.choiceChipText,
                        filterType === f && styles.choiceChipTextActive,
                      ]}
                    >
                      {f}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {filteredEntries.length === 0 ? (
                <Text style={styles.hintText}>Koi entry nahi mili.</Text>
              ) : (
                filteredEntries.map((item) => {
                  const flow =
                    item.flowDirection ||
                    getFlowForType(item.entryType, typeFlows);
                  const isOut = flow === 'out';
                  return (
                    <View key={item.id} style={styles.recordItem}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.recordTitle}>
                          {item.contributor} • {item.entryType}
                        </Text>
                        <Text style={styles.recordSub}>
                          {item.receiptNo} | {item.category} | {item.date}
                        </Text>
                        {item.note ? (
                          <Text style={styles.recordSub}>{item.note}</Text>
                        ) : null}
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 6 }}>
                        <Text
                          style={[
                            styles.recordAmount,
                            isOut
                              ? { color: '#b91c1c' }
                              : { color: '#15803d' },
                          ]}
                        >
                          {isOut ? '↑ -' : '↓ +'}₹{item.amount}
                        </Text>
                        <View style={{ flexDirection: 'row', gap: 6 }}>
                          <TouchableOpacity
                            style={styles.smallBtn}
                            onPress={() => setSelectedReceipt(item)}
                          >
                            <Text style={styles.smallBtnText}>Receipt</Text>
                          </TouchableOpacity>
                          {canDeleteEntry && (
                            <TouchableOpacity
                              style={styles.smallDangerBtn}
                              onPress={() => confirmDeleteEntry(item)}
                            >
                              <Text style={styles.smallDangerText}>Del</Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      </View>
                    </View>
                  );
                })
              )}
            </View>
          </View>
        </ScrollView>
      )}

      {/* Drawer 1: Create Category */}
      {role && bottomDrawer === 'category' && canCreateCategory && (
        <View
          style={[
            styles.drawer,
            styles.fullScreenDrawer,
            { top: headerEstimatedHeight + 8, bottom: drawerBottomOffset },
          ]}
        >
          <View style={styles.drawerTop}>
            <Text style={styles.drawerTitle}>
              Create Category ({categories.length})
            </Text>
            <TouchableOpacity onPress={() => setBottomDrawer(null)}>
              <Text style={styles.closeText}>✕ Close</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.fullDrawerScroll}
            contentContainerStyle={{ paddingBottom: 16 }}
          >
            {categoryMsg ? (
              <Text style={styles.successText}>{categoryMsg}</Text>
            ) : null}

            <Text style={styles.label}>Category Name</Text>
            <TextInput
              style={styles.input}
              value={categoryName}
              onChangeText={setCategoryName}
              placeholder="e.g. Sadqa / Masjid Fund / Yateem Help"
            />

            <Text style={styles.label}>Default Type</Text>
            <View style={styles.chipRow}>
              {entryTypeOptions.map((t) => {
                const flow = getFlowForType(t, typeFlows);
                return (
                  <View key={t} style={styles.typeChipWithDel}>
                    <TouchableOpacity
                      style={[
                        styles.choiceChip,
                        categoryDefaultType === t && styles.choiceChipActive,
                      ]}
                      onPress={() => setCategoryDefaultType(t)}
                    >
                      <Text
                        style={[
                          styles.choiceChipText,
                          categoryDefaultType === t &&
                            styles.choiceChipTextActive,
                        ]}
                      >
                        {flow === 'out' ? '↑ ' : '↓ '}
                        {t}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.typeMiniDelBtn}
                      onPress={() => handleDeleteDefaultType(t)}
                    >
                      <Text style={styles.typeMiniDelText}>✕</Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
            </View>

            <Text style={styles.label}>Add Default Type</Text>
            <View style={styles.chipRow}>
              <TouchableOpacity
                style={[
                  styles.choiceChip,
                  newTypeFlow === 'in' && styles.choiceChipActive,
                ]}
                onPress={() => setNewTypeFlow('in')}
              >
                <Text
                  style={[
                    styles.choiceChipText,
                    newTypeFlow === 'in' && styles.choiceChipTextActive,
                  ]}
                >
                  ↓ IN (Jama / +)
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.choiceChip,
                  newTypeFlow === 'out' && styles.choiceChipActive,
                ]}
                onPress={() => setNewTypeFlow('out')}
              >
                <Text
                  style={[
                    styles.choiceChipText,
                    newTypeFlow === 'out' && styles.choiceChipTextActive,
                  ]}
                >
                  ↑ OUT (Kharch / -)
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.searchRow}>
              <TextInput
                style={[styles.input, { flex: 1, marginBottom: 0 }]}
                value={newDefaultTypeName}
                onChangeText={setNewDefaultTypeName}
                placeholder="e.g. Sadqa / Lillah / Tailoring"
              />
              <TouchableOpacity
                style={styles.smallBtn}
                onPress={handleAddDefaultType}
              >
                <Text style={styles.smallBtnText}>+ Add Type</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={handleCreateCategory}
            >
              <Text style={styles.primaryBtnText}>+ Add Category</Text>
            </TouchableOpacity>

            <Text style={[styles.sectionTitle, { marginTop: 16 }]}>
              Existing Categories ({categories.length})
            </Text>

            {categories.map((c) => (
              <View key={c.id} style={styles.recordItem}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.recordTitle}>{c.name}</Text>
                  <Text style={styles.recordSub}>
                    Default Type: {c.defaultType} (
                    {getFlowForType(c.defaultType, typeFlows) === 'out'
                      ? '↑ OUT'
                      : '↓ IN'}
                    )
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.smallDangerBtn}
                  onPress={() => deleteCategory(c)}
                >
                  <Text style={styles.smallDangerText}>Remove</Text>
                </TouchableOpacity>
              </View>
            ))}
          </ScrollView>
        </View>
      )}

      {/* Drawer 2: Add Document */}
      {role && bottomDrawer === 'document' && (
        <View
          style={[
            styles.drawer,
            styles.fullScreenDrawer,
            { top: headerEstimatedHeight + 8, bottom: drawerBottomOffset },
          ]}
        >
          <View style={styles.drawerTop}>
            <Text style={styles.drawerTitle}>
              Add Document ({documents.length})
            </Text>
            <TouchableOpacity onPress={() => setBottomDrawer(null)}>
              <Text style={styles.closeText}>✕ Close</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.fullDrawerScroll}
            contentContainerStyle={{ paddingBottom: 16 }}
          >
            {docMsg ? <Text style={styles.successText}>{docMsg}</Text> : null}

            <Text style={styles.label}>Document Title</Text>
            <TextInput
              style={styles.input}
              value={docTitle}
              onChangeText={setDocTitle}
              placeholder="e.g. Zakat Slip / Masjid Bill"
            />

            <Text style={styles.label}>Document / File No.</Text>
            <TextInput
              style={styles.input}
              value={docRef}
              onChangeText={setDocRef}
              placeholder="Optional reference number"
            />

            <Text style={styles.label}>Donor / Recipient Name</Text>
            <TextInput
              style={styles.input}
              value={linkedName}
              onChangeText={setLinkedName}
              placeholder="Optional name"
            />

            <Text style={styles.label}>Category</Text>
            <View style={styles.chipRow}>
              {categories.map((c) => (
                <TouchableOpacity
                  key={c.id}
                  style={[
                    styles.choiceChip,
                    activeDocCategory === c.name && styles.choiceChipActive,
                  ]}
                  onPress={() => setDocCategory(c.name)}
                >
                  <Text
                    style={[
                      styles.choiceChipText,
                      activeDocCategory === c.name &&
                        styles.choiceChipTextActive,
                    ]}
                  >
                    {c.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Document Title</Text>
            <TextInput
              style={styles.input}
              value={attachmentTitleInput}
              onChangeText={setAttachmentTitleInput}
              placeholder="Document Title likhein"
            />
            <View style={styles.uploadBtnRow}>
              <TouchableOpacity
                style={styles.uploadBtn}
                onPress={handlePickImage}
              >
                <Text style={styles.uploadBtnText}>📷 Upload Image</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.uploadBtn}
                onPress={handlePickPdf}
              >
                <Text style={styles.uploadBtnText}>📄 Upload PDF</Text>
              </TouchableOpacity>
            </View>

            {attachedFile && (
              <View style={styles.attachedBox}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.attachedName}>
                    {attachedFile.kind === 'image' ? 'Image:' : 'PDF:'}{' '}
                    {getFileDisplayTitle(attachedFile)}
                  </Text>
                  {typeof attachedFile.size === 'number' && (
                    <Text style={styles.recordSub}>
                      {(attachedFile.size / 1024).toFixed(1)} KB
                    </Text>
                  )}
                </View>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <TouchableOpacity
                    style={styles.smallBtn}
                    onPress={() => {
                      void downloadFileToLocalStorage(attachedFile);
                    }}
                  >
                    <Text style={styles.smallBtnText}>
                      {attachedFile.kind === 'image' ? 'JPG' : 'Download'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.smallBtn}
                    onPress={() =>
                      void handleViewAttachment({
                        title: getFileDisplayTitle(attachedFile),
                        subtitle:
                          attachedFile.kind === 'image'
                            ? 'Image Document (Draft)'
                            : 'PDF Document (Draft)',
                        attachment: attachedFile,
                        onDelete: () => setAttachedFile(undefined),
                      })
                    }
                  >
                    <Text style={styles.smallBtnText}>View</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() =>
                      confirmRemoveAction(
                        getFileDisplayTitle(attachedFile),
                        () => setAttachedFile(undefined)
                      )
                    }
                    style={styles.smallDangerBtn}
                  >
                    <Text style={styles.smallDangerText}>Remove</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            <Text style={styles.label}>Notes / Details</Text>
            <TextInput
              style={styles.input}
              value={docNotes}
              onChangeText={setDocNotes}
              placeholder="Document notes / details"
            />

            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={handleAddDocument}
            >
              <Text style={styles.primaryBtnText}>+ Save Document</Text>
            </TouchableOpacity>

            <Text style={[styles.sectionTitle, { marginTop: 16 }]}>
              Saved Documents ({documents.length})
            </Text>

            <ScrollView
              horizontal
              style={styles.benTableScroll}
              contentContainerStyle={{ minWidth: 640 }}
            >
              <View style={{ flex: 1 }}>
                <View style={styles.benHeaderRow}>
                  <Text style={[styles.benCellHeader, { flex: 1.4 }]}>
                    Document Title
                  </Text>
                  <Text style={[styles.benCellHeader, { flex: 1.2 }]}>
                    Category & Ref
                  </Text>
                  <Text style={[styles.benCellHeader, { flex: 1.1 }]}>
                    Date & Time
                  </Text>
                  <Text style={[styles.benCellHeader, { flex: 1.2 }]}>
                    File
                  </Text>
                  <Text style={[styles.benCellHeader, { width: 150 }]}>
                    Action
                  </Text>
                </View>

                {documents.length === 0 ? (
                  <Text style={styles.hintText}>
                    Abhi koi document save nahi hai.
                  </Text>
                ) : (
                  documents.map((doc) => (
                    <View key={doc.id} style={styles.benDataRow}>
                      <Text
                        style={[
                          styles.benCell,
                          { flex: 1.4, fontWeight: '700' },
                        ]}
                      >
                        {doc.docTitle}
                      </Text>
                      <Text style={[styles.benCell, { flex: 1.2 }]}>
                        {doc.category} ({doc.docRef})
                      </Text>
                      <Text style={[styles.benCell, { flex: 1.1 }]}>
                        {doc.date} • {doc.uploadTime}
                      </Text>
                      <Text style={[styles.benCell, { flex: 1.2 }]}>
                        {doc.attachment
                          ? `${
                              doc.attachment.kind === 'image'
                                ? '📷 Image'
                                : '📄 PDF'
                            }: ${getFileDisplayTitle(doc.attachment)}`
                          : 'No File'}
                      </Text>
                      <View
                        style={{
                          width: 150,
                          flexDirection: 'row',
                          gap: 6,
                          justifyContent: 'flex-end',
                        }}
                      >
                        {doc.attachment && (
                          <>
                            <TouchableOpacity
                              style={styles.smallBtn}
                              onPress={() => {
                                void downloadFileToLocalStorage(doc.attachment!);
                              }}
                            >
                              <Text style={styles.smallBtnText}>
                                {doc.attachment.kind === 'image'
                                  ? 'JPG'
                                  : 'Download'}
                              </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={styles.smallBtn}
                              onPress={() =>
                                void handleViewAttachment({
                                  title: doc.docTitle,
                                  subtitle: `Uploaded: ${doc.date} at ${doc.uploadTime}`,
                                  attachment: doc.attachment!,
                                  onDelete: () => deleteDocument(doc.id),
                                })
                              }
                            >
                              <Text style={styles.smallBtnText}>View</Text>
                            </TouchableOpacity>
                          </>
                        )}
                        <TouchableOpacity
                          style={styles.smallDangerBtn}
                          onPress={() => confirmDeleteDocument(doc)}
                        >
                          <Text style={styles.smallDangerText}>Del</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))
                )}
              </View>
            </ScrollView>
          </ScrollView>
        </View>
      )}

      {/* Drawer 3: Beneficiary List */}
      {role && bottomDrawer === 'beneficiary' && (
        <View
          style={[
            styles.drawer,
            styles.fullScreenDrawer,
            { top: headerEstimatedHeight + 8, bottom: drawerBottomOffset },
          ]}
        >
          <View style={styles.drawerTop}>
            <Text style={styles.drawerTitle}>
              Beneficiary List ({beneficiaries.length})
            </Text>
            <TouchableOpacity onPress={() => setBottomDrawer(null)}>
              <Text style={styles.closeText}>✕ Close</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.fullDrawerScroll}
            contentContainerStyle={{ paddingBottom: 16 }}
          >
            {benMsg ? <Text style={styles.successText}>{benMsg}</Text> : null}

            <Text style={styles.label}>Name</Text>
            <TextInput
              style={styles.input}
              value={benName}
              onChangeText={setBenName}
              placeholder="Beneficiary full name"
            />

            <Text style={styles.label}>Mobile Number</Text>
            <TextInput
              style={styles.input}
              value={benMobile}
              onChangeText={setBenMobile}
              placeholder="e.g. 9876543210"
              keyboardType="phone-pad"
            />

            <Text style={styles.label}>Resident Address</Text>
            <TextInput
              style={styles.input}
              value={benAddress}
              onChangeText={setBenAddress}
              placeholder="House / Area / City address"
            />

            <Text style={styles.label}>Help Type</Text>
            <View style={styles.chipRow}>
              {HELP_TYPES.map((ht) => (
                <TouchableOpacity
                  key={ht}
                  style={[
                    styles.choiceChip,
                    benHelpType === ht && styles.choiceChipActive,
                  ]}
                  onPress={() => setBenHelpType(ht)}
                >
                  <Text
                    style={[
                      styles.choiceChipText,
                      benHelpType === ht && styles.choiceChipTextActive,
                    ]}
                  >
                    {ht}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              style={styles.input}
              value={benHelpType}
              onChangeText={setBenHelpType}
              placeholder="Custom help type"
            />

            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={handleAddBeneficiary}
            >
              <Text style={styles.primaryBtnText}>+ Add Beneficiary</Text>
            </TouchableOpacity>

            <View style={styles.benFilterBox}>
              <Text style={[styles.sectionTitle, { marginBottom: 6 }]}>
                Filter & Search ({filteredBeneficiaries.length}/
                {beneficiaries.length})
              </Text>

              <View style={styles.chipRow}>
                {BENEFICIARY_FILTER_OPTIONS.map((opt) => (
                  <TouchableOpacity
                    key={opt.key}
                    style={[
                      styles.choiceChip,
                      benFilterField === opt.key && styles.choiceChipActive,
                    ]}
                    onPress={() => setBenFilterField(opt.key)}
                  >
                    <Text
                      style={[
                        styles.choiceChipText,
                        benFilterField === opt.key && styles.choiceChipTextActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.searchRow}>
                <TextInput
                  style={[styles.input, { flex: 1, marginBottom: 0 }]}
                  value={benSearchQuery}
                  onChangeText={setBenSearchQuery}
                  placeholder={`Search by ${activeFilterOption.label}...`}
                />
                {benSearchQuery.length > 0 && (
                  <TouchableOpacity
                    style={styles.clearSearchBtn}
                    onPress={() => setBenSearchQuery('')}
                  >
                    <Text style={styles.clearSearchText}>Clear</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>

            <ScrollView
              horizontal
              style={styles.benTableScroll}
              contentContainerStyle={{ minWidth: 560 }}
            >
              <View style={{ flex: 1 }}>
                <View style={styles.benHeaderRow}>
                  <Text style={[styles.benCellHeader, { flex: 1.2 }]}>
                    Name
                  </Text>
                  <Text style={[styles.benCellHeader, { flex: 1 }]}>
                    Mobile Number
                  </Text>
                  <Text style={[styles.benCellHeader, { flex: 1.6 }]}>
                    Resident Address
                  </Text>
                  <Text style={[styles.benCellHeader, { flex: 1 }]}>
                    Help Type
                  </Text>
                  <Text style={[styles.benCellHeader, { width: 56 }]}>
                    Action
                  </Text>
                </View>

                {filteredBeneficiaries.length === 0 ? (
                  <Text style={styles.hintText}>
                    {beneficiaries.length === 0
                      ? 'Abhi koi beneficiary add nahi hua hai.'
                      : 'Search ya filter ke mutabik koi beneficiary nahi mila.'}
                  </Text>
                ) : (
                  filteredBeneficiaries.map((ben) => (
                    <View key={ben.id} style={styles.benDataRow}>
                      <Text
                        style={[
                          styles.benCell,
                          { flex: 1.2, fontWeight: '700' },
                        ]}
                      >
                        {ben.name}
                      </Text>
                      <Text style={[styles.benCell, { flex: 1 }]}>
                        {ben.mobileNumber}
                      </Text>
                      <Text style={[styles.benCell, { flex: 1.6 }]}>
                        {ben.residentAddress}
                      </Text>
                      <Text style={[styles.benCell, { flex: 1 }]}>
                        {ben.helpType}
                      </Text>
                      <View style={{ width: 56, alignItems: 'flex-end' }}>
                        <TouchableOpacity
                          style={styles.smallDangerBtn}
                          onPress={() => confirmDeleteBeneficiary(ben)}
                        >
                          <Text style={styles.smallDangerText}>Del</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))
                )}
              </View>
            </ScrollView>
          </ScrollView>
        </View>
      )}

      {/* Drawer 5: Chat Directory */}
      {role && bottomDrawer === 'chat' && (
        <View
          style={[
            styles.drawer,
            styles.fullScreenDrawer,
            { top: headerEstimatedHeight + 8, bottom: drawerBottomOffset },
          ]}
        >
          <View style={styles.drawerTop}>
            <View>
              <Text style={styles.drawerTitle}>
                Chat • {chatSenderName} ({myChatRole.toUpperCase()})
              </Text>
              <Text style={styles.chatSubHint}>
                Kisi bhi naam par click karein — alag chat box open hoga
              </Text>
            </View>
            <TouchableOpacity onPress={() => setBottomDrawer(null)}>
              <Text style={styles.closeText}>✕ Close</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.chipRow}>
            {(
              [
                { key: 'user', label: `User Chat (${userTabPeers.length})` },
                {
                  key: 'trusty',
                  label: `Trusty Chat (${trustyTabPeers.length})`,
                },
                {
                  key: 'admin',
                  label:
                    role !== 'admin' && adminUnreadCount > 0
                      ? `Admin Chat (${adminUnreadCount})`
                      : 'Admin Chat',
                },
                {
                  key: 'groups',
                  label: `Create Group (${myGroupsAsPeers.length})`,
                },
              ] as { key: ChatSubTab; label: string }[]
            ).map((tab) => (
              <TouchableOpacity
                key={tab.key}
                style={[
                  styles.choiceChip,
                  chatSubTab === tab.key && styles.choiceChipActive,
                ]}
                onPress={() => setChatSubTab(tab.key)}
              >
                <Text
                  style={[
                    styles.choiceChipText,
                    chatSubTab === tab.key && styles.choiceChipTextActive,
                  ]}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <ScrollView
            style={styles.fullDrawerScroll}
            contentContainerStyle={{ paddingBottom: 16 }}
          >
            {chatSubTab === 'groups' && (
              <View style={styles.groupBuilderBox}>
                <Text style={styles.label}>New Group Name</Text>
                <TextInput
                  style={styles.input}
                  value={newGroupName}
                  onChangeText={setNewGroupName}
                  placeholder="e.g. Trust Committee / Zakat Team"
                />
                <Text style={styles.label}>
                  Select Members ({selectedGroupMemberKeys.length} selected)
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.peerBarRow}
                >
                  {allDirectoryMembers
                    .filter((m) => m.key !== myChatKey)
                    .map((m) => {
                      const checked = selectedGroupMemberKeys.includes(m.key);
                      return (
                        <TouchableOpacity
                          key={m.key}
                          style={[
                            styles.peerChip,
                            checked && styles.peerChipActive,
                          ]}
                          onPress={() => toggleGroupMember(m.key)}
                        >
                          <Text
                            style={[
                              styles.peerChipText,
                              checked && styles.peerChipTextActive,
                            ]}
                          >
                            {checked ? '✓ ' : '+ '}
                            {m.name} [{m.role.toUpperCase()}]
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                </ScrollView>
                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={handleCreateChatGroup}
                >
                  <Text style={styles.primaryBtnText}>
                    + Create & Open Group Chat
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {currentTabPeers.length === 0 ? (
              <Text style={styles.hintText}>
                {chatSubTab === 'user'
                  ? 'Koi User chat contact nahi hai.'
                  : chatSubTab === 'trusty'
                  ? 'Koi Trusty chat contact nahi hai.'
                  : chatSubTab === 'admin'
                  ? 'Aap already Admin login mein hain.'
                  : 'Abhi koi group nahi bana hai.'}
              </Text>
            ) : (
              currentTabPeers.map((peer) => {
                const unreadCount = getUnreadForPeer(peer);
                const presence = presenceMap[peer.key];
                const isOnline = Boolean(presence?.isOnline);
                const presenceText =
                  peer.role === 'group'
                    ? 'Group Chat'
                    : isOnline
                    ? '● Online'
                    : formatLastSeen(presence?.lastSeenAt);

                const badgeStyle =
                  peer.role === 'admin'
                    ? styles.chatAdminBadge
                    : peer.role === 'trusty'
                    ? styles.chatTrustyBadge
                    : peer.role === 'group'
                    ? styles.chatGroupBadge
                    : styles.chatUserBadge;
                const badgeTextStyle =
                  peer.role === 'admin'
                    ? styles.chatAdminText
                    : peer.role === 'trusty'
                    ? styles.chatTrustyText
                    : peer.role === 'group'
                    ? styles.chatGroupText
                    : styles.chatUserText;
                const badgeLabel =
                  peer.role === 'group' ? 'GROUP' : peer.role.toUpperCase();

                return (
                  <TouchableOpacity
                    key={peer.key}
                    style={styles.contactCardRow}
                    onPress={() => openSeparateChatBox(peer)}
                  >
                    <View style={{ flex: 1 }}>
                      <View style={styles.chatHeaderRow}>
                        <Text style={styles.recordTitle}>{peer.name}</Text>
                        <View style={[styles.chatRoleBadge, badgeStyle]}>
                          <Text style={[styles.chatRoleText, badgeTextStyle]}>
                            {badgeLabel}
                          </Text>
                        </View>
                      </View>
                      <Text
                        style={[
                          styles.recordSub,
                          isOnline && { color: '#15803d', fontWeight: '700' },
                        ]}
                      >
                        {presenceText}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 4 }}>
                      {unreadCount > 0 ? (
                        <View style={styles.unreadPill}>
                          <Text style={styles.unreadPillText}>
                            {unreadCount}
                          </Text>
                        </View>
                      ) : null}
                      <Text style={styles.openChatText}>Open Chat ›</Text>
                    </View>
                  </TouchableOpacity>
                );
              })
            )}
          </ScrollView>
        </View>
      )}

      {/* Separate Chat Box Window Modal */}
      <Modal
        visible={Boolean(role && chatWindowOpen && activePeer)}
        transparent={false}
        animationType="slide"
        onRequestClose={() => setChatWindowOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={Platform.OS === 'ios' ? topInset : 0}
          style={[
            styles.chatWindowPage,
            { paddingTop: topInset, paddingBottom: bottomInset },
          ]}
        >
          <View style={styles.chatWindowHeader}>
            <View style={{ flex: 1 }}>
              <View style={styles.chatHeaderRow}>
                <Text style={styles.chatWindowTitle} numberOfLines={1}>
                  {activePeer?.name || 'Chat'}
                </Text>
                {activePeer && (
                  <View style={styles.chatWindowBadge}>
                    <Text style={styles.chatWindowBadgeText}>
                      {activePeer.role === 'group'
                        ? 'GROUP'
                        : activePeer.role.toUpperCase()}
                    </Text>
                  </View>
                )}
              </View>
              <Text
                style={[
                  styles.chatWindowStatus,
                  activePeer?.role !== 'group' &&
                    presenceMap[activePeer?.key || '']?.isOnline && {
                      color: '#86efac',
                    },
                ]}
              >
                {activePeer?.role === 'group'
                  ? 'Group Conversation'
                  : presenceMap[activePeer?.key || '']?.isOnline
                  ? '● Online'
                  : formatLastSeen(presenceMap[activePeer?.key || '']?.lastSeenAt)}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.fullCloseBtn}
              onPress={() => setChatWindowOpen(false)}
            >
              <Text style={styles.fullCloseText}>✕ Close</Text>
            </TouchableOpacity>
          </View>

          <FlatList
            ref={chatListRef}
            data={activeThreadMessages}
            keyExtractor={(item) => item.id}
            style={{ flex: 1 }}
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() =>
              chatListRef.current?.scrollToEnd({ animated: true })
            }
            contentContainerStyle={styles.chatWindowList}
            ListEmptyComponent={
              <Text style={styles.hintText}>
                {activePeer
                  ? `${activePeer.name} ke saath chat shuru karein.`
                  : 'Messages yahan dikhenge.'}
              </Text>
            }
            renderItem={({ item }) => {
              const isMine = item.senderKey === myChatKey;
              const badgeStyle =
                item.senderRole === 'admin'
                  ? styles.chatAdminBadge
                  : item.senderRole === 'trusty'
                  ? styles.chatTrustyBadge
                  : styles.chatUserBadge;
              const badgeTextStyle =
                item.senderRole === 'admin'
                  ? styles.chatAdminText
                  : item.senderRole === 'trusty'
                  ? styles.chatTrustyText
                  : styles.chatUserText;
              const badgeText =
                item.senderRole === 'admin'
                  ? 'ADMIN'
                  : item.senderRole === 'trusty'
                  ? 'TRUSTY'
                  : 'USER';

              return (
                <View
                  style={[
                    styles.chatBubble,
                    isMine ? styles.chatBubbleMine : styles.chatBubbleOther,
                  ]}
                >
                  <View style={styles.chatHeaderRow}>
                    <Text style={styles.chatSenderName}>{item.senderName}</Text>
                    <View style={[styles.chatRoleBadge, badgeStyle]}>
                      <Text style={[styles.chatRoleText, badgeTextStyle]}>
                        {badgeText}
                      </Text>
                    </View>
                  </View>

                  {item.attachment?.kind === 'image' && (
                    <TouchableOpacity
                      onPress={() =>
                        void handleViewAttachment({
                          title: item.attachment?.name || 'Chat Image',
                          subtitle: `${item.senderName} • ${item.createdAt}`,
                          attachment: {
                            kind: 'image',
                            name: item.attachment?.name || 'chat_image.jpg',
                            uri: item.attachment?.uri || '',
                            mimeType: 'image/jpeg',
                          },
                        })
                      }
                    >
                      <Image
                        source={{ uri: item.attachment.uri }}
                        style={styles.chatImageThumb}
                        resizeMode="cover"
                      />
                    </TouchableOpacity>
                  )}

                  {item.attachment?.kind === 'audio' && (
                    <TouchableOpacity
                      style={styles.audioBubbleBtn}
                      onPress={() => {
                        void playVoiceMessage(item);
                      }}
                    >
                      <Text style={styles.audioBubbleText}>
                        {playingAudioId === item.id
                          ? '⏸ Playing...'
                          : '▶ Voice Message'}{' '}
                        ({item.attachment.durationSec || 1}s)
                      </Text>
                    </TouchableOpacity>
                  )}

                  {item.text ? (
                    <Text style={styles.chatBodyText}>{item.text}</Text>
                  ) : null}

                  <View style={styles.chatMetaRow}>
                    <Text style={styles.chatTimeText}>{item.createdAt}</Text>
                    {isMine && (
                      <Text
                        style={[
                          styles.tickText,
                          item.readByReceiver
                            ? styles.doubleBlueTick
                            : styles.singleGreyTick,
                        ]}
                      >
                        {item.readByReceiver ? '✓✓' : '✓'}
                      </Text>
                    )}
                  </View>
                </View>
              );
            }}
          />

          {(chatImageDraft || chatAudioDraft) && (
            <View style={styles.chatDraftPreviewBar}>
              <Text style={styles.fileTag} numberOfLines={1}>
                {chatImageDraft
                  ? `📷 Image ready: ${chatImageDraft.name}`
                  : `🎙 Voice ready: ${chatAudioDraft?.name} (${
                      chatAudioDraft?.durationSec || 1
                    }s)`}
              </Text>
              <TouchableOpacity
                style={styles.smallDangerBtn}
                onPress={() => {
                  setChatImageDraft(null);
                  setChatAudioDraft(null);
                }}
              >
                <Text style={styles.smallDangerText}>Remove</Text>
              </TouchableOpacity>
            </View>
          )}

          <View style={styles.chatWindowInputBar}>
            <TouchableOpacity
              style={styles.mediaIconBtn}
              onPress={() => {
                void pickChatImage();
              }}
            >
              <Text style={styles.mediaIconText}>📷</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.mediaIconBtn,
                isRecordingVoice && styles.recordingBtnActive,
              ]}
              onPress={() => {
                void toggleVoiceRecording();
              }}
            >
              <Text style={styles.mediaIconText}>
                {isRecordingVoice ? '⏹' : '🎙'}
              </Text>
            </TouchableOpacity>

            <TextInput
              style={[styles.input, styles.chatInputBox]}
              value={chatDraft}
              onChangeText={setChatDraft}
              placeholder="Message likhein..."
              placeholderTextColor="#64748b"
              multiline
              textAlignVertical="top"
            />

            <TouchableOpacity
              style={[
                styles.chatSendBtn,
                !chatDraft.trim() &&
                  !chatImageDraft &&
                  !chatAudioDraft && { opacity: 0.5 },
              ]}
              disabled={
                !chatDraft.trim() && !chatImageDraft && !chatAudioDraft
              }
              onPress={handleSendPrivateMessage}
            >
              <Text style={styles.primaryBtnText}>Send</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Drawer 4: Account, Users Details & Trusty Details Panel */}
      {role && bottomDrawer === 'account' && (
        <View
          style={[
            styles.drawer,
            styles.fullScreenDrawer,
            { top: headerEstimatedHeight + 8, bottom: drawerBottomOffset },
          ]}
        >
          <View style={styles.drawerTop}>
            <Text style={styles.drawerTitle}>
              Account • Users & Trusty Details
            </Text>
            <TouchableOpacity onPress={() => setBottomDrawer(null)}>
              <Text style={styles.closeText}>✕ Close</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.chipRow}>
            <TouchableOpacity
              style={[
                styles.choiceChip,
                accountTab === 'overview' && styles.choiceChipActive,
              ]}
              onPress={() => setAccountTab('overview')}
            >
              <Text
                style={[
                  styles.choiceChipText,
                  accountTab === 'overview' && styles.choiceChipTextActive,
                ]}
              >
                Account
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.choiceChip,
                accountTab === 'appUpdate' && styles.choiceChipActive,
              ]}
              onPress={() => setAccountTab('appUpdate')}
            >
              <Text
                style={[
                  styles.choiceChipText,
                  accountTab === 'appUpdate' && styles.choiceChipTextActive,
                ]}
              >
                App Update{updateAvailable ? ' • NEW' : ''}
              </Text>
            </TouchableOpacity>

            {role === 'admin' && (
              <>
                <TouchableOpacity
                  style={[
                    styles.choiceChip,
                    accountTab === 'createUser' && styles.choiceChipActive,
                  ]}
                  onPress={() => setAccountTab('createUser')}
                >
                  <Text
                    style={[
                      styles.choiceChipText,
                      accountTab === 'createUser' && styles.choiceChipTextActive,
                    ]}
                  >
                    Create User
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.choiceChip,
                    accountTab === 'userList' && styles.choiceChipActive,
                  ]}
                  onPress={() => setAccountTab('userList')}
                >
                  <Text
                    style={[
                      styles.choiceChipText,
                      accountTab === 'userList' && styles.choiceChipTextActive,
                    ]}
                  >
                    Users Details ({users.length})
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.choiceChip,
                    accountTab === 'createTrusty' && styles.choiceChipActive,
                  ]}
                  onPress={() => setAccountTab('createTrusty')}
                >
                  <Text
                    style={[
                      styles.choiceChipText,
                      accountTab === 'createTrusty' &&
                        styles.choiceChipTextActive,
                    ]}
                  >
                    Create Trusty
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.choiceChip,
                    accountTab === 'trustyList' && styles.choiceChipActive,
                  ]}
                  onPress={() => setAccountTab('trustyList')}
                >
                  <Text
                    style={[
                      styles.choiceChipText,
                      accountTab === 'trustyList' && styles.choiceChipTextActive,
                    ]}
                  >
                    Trusty Details ({trusties.length})
                  </Text>
                </TouchableOpacity>
              </>
            )}
          </View>

          <ScrollView
            style={styles.fullDrawerScroll}
            contentContainerStyle={{ paddingBottom: 16 }}
          >
            {accountTab === 'appUpdate' && (
              <View style={styles.changePassCard}>
                <Text style={styles.myStatsHeading}>App Update</Text>
                <Text style={styles.infoLine}>
                  Current Version: v{CURRENT_BUILD_NUMBER}
                </Text>
                <Text style={styles.infoLine}>
                  Latest Build:{' '}
                  {latestReleaseInfo?.version || `v${CURRENT_BUILD_NUMBER}`}
                </Text>
                {latestReleaseInfo?.updatedAt ? (
                  <Text style={styles.recordSub}>
                    Updated: {latestReleaseInfo.updatedAt}
                  </Text>
                ) : null}

                {updateStatusMsg ? (
                  <Text style={styles.successText}>{updateStatusMsg}</Text>
                ) : null}

                <TouchableOpacity
                  style={[
                    styles.primaryBtn,
                    checkingUpdate && { opacity: 0.6 },
                  ]}
                  disabled={checkingUpdate}
                  onPress={() => {
                    void handleCheckForAppUpdate();
                  }}
                >
                  <Text style={styles.primaryBtnText}>
                    {checkingUpdate
                      ? 'Checking Update...'
                      : 'Check for App Update'}
                  </Text>
                </TouchableOpacity>

                {updateAvailable && latestApkUrl ? (
                  <View style={styles.updateActionRow}>
                    <TouchableOpacity
                      style={styles.downloadLaterBtn}
                      onPress={handleDownloadLater}
                    >
                      <Text style={styles.downloadLaterText}>
                        Download Later
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.downloadNowBtn}
                      onPress={() => {
                        void handleOpenApkDownloadUrl(latestApkUrl);
                      }}
                    >
                      <Text style={styles.downloadNowText}>
                        ⬇ Download Now ({latestReleaseInfo?.version || 'New'})
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
              </View>
            )}

            {accountTab === 'overview' && (
              <View style={{ marginTop: 8 }}>
                <View style={styles.myStatsBox}>
                  <Text style={styles.myStatsHeading}>
                    {role === 'admin'
                      ? 'Overall Trust Activity'
                      : 'My Activity'}
                  </Text>
                  <View style={styles.myStatsRow}>
                    <View style={styles.myStatItem}>
                      <Text style={styles.myStatLabel}>Entries</Text>
                      <Text style={styles.myStatValue}>{myEntries.length}</Text>
                    </View>
                    <View style={styles.myStatItem}>
                      <Text style={styles.myStatLabel}>Documents</Text>
                      <Text style={styles.myStatValue}>
                        {myDocuments.length}
                      </Text>
                    </View>
                    <View style={styles.myStatItem}>
                      <Text style={styles.myStatLabel}>Jama (+)</Text>
                      <Text
                        style={[styles.myStatValue, { color: '#15803d' }]}
                      >
                        ₹{myEntriesCreditTotal}
                      </Text>
                    </View>
                    <View style={styles.myStatItem}>
                      <Text style={styles.myStatLabel}>Kharch (-)</Text>
                      <Text
                        style={[styles.myStatValue, { color: '#b91c1c' }]}
                      >
                        ₹{myEntriesExpenseTotal}
                      </Text>
                    </View>
                  </View>
                </View>

                {activeProfile?.profilePhotoUri ? (
                  <View style={{ alignItems: 'center', marginBottom: 10 }}>
                    <Image
                      source={{ uri: activeProfile.profilePhotoUri }}
                      style={styles.detailModalAvatar}
                    />
                  </View>
                ) : null}
                <Text style={styles.infoLine}>
                  Role:{' '}
                  {role === 'admin'
                    ? 'Admin'
                    : role === 'trusty'
                    ? 'Trusty'
                    : 'User'}
                </Text>
                <Text style={styles.infoLine}>
                  Name:{' '}
                  {role === 'admin'
                    ? 'System Admin'
                    : activeProfile?.fullName || '-'}
                </Text>
                <Text style={styles.infoLine}>
                  Username:{' '}
                  {role === 'admin'
                    ? adminCreds.username
                    : activeProfile?.username || '-'}
                </Text>
                {role === 'admin' && (
                  <Text style={styles.infoLine}>
                    Current Admin Password: {adminCreds.password}
                  </Text>
                )}
                {activeProfile && (
                  <>
                    <Text style={styles.infoLine}>
                      Contact: {activeProfile.contactNumber || '-'}
                    </Text>
                    <Text style={styles.infoLine}>
                      Alternate: {activeProfile.alternateNumber || '-'}
                    </Text>
                    <Text style={styles.infoLine}>
                      Email: {activeProfile.email || '-'}
                    </Text>
                    <Text style={styles.infoLine}>
                      Address: {activeProfile.residentialAddress || '-'}
                    </Text>
                    <Text style={styles.infoLine}>
                      PAN: {activeProfile.panNumber || '-'}
                    </Text>
                    <Text style={styles.infoLine}>
                      Aadhaar: [Aadhaar Redacted]
                    </Text>
                    <Text style={styles.infoLine}>
                      Blood Group: {activeProfile.bloodGroup || '-'}
                    </Text>
                    <Text style={styles.infoLine}>
                      Documents ({activeProfile.userDocuments.length}):
                    </Text>
                    {activeProfile.userDocuments.length === 0 ? (
                      <Text style={styles.recordSub}>Koi document nahi.</Text>
                    ) : (
                      activeProfile.userDocuments.map((pdfItem, idx) => (
                        <View
                          key={`${pdfItem.uri}-${idx}`}
                          style={styles.pdfChipRow}
                        >
                          <Text style={styles.fileTag} numberOfLines={1}>
                            Title: {getFileDisplayTitle(pdfItem)}
                          </Text>
                          <View style={{ flexDirection: 'row', gap: 6 }}>
                            <TouchableOpacity
                              style={styles.smallBtn}
                              onPress={() => {
                                void downloadFileToLocalStorage(pdfItem);
                              }}
                            >
                              <Text style={styles.smallBtnText}>Download</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={styles.smallBtn}
                              onPress={() =>
                                void handleViewAttachment({
                                  title: getFileDisplayTitle(pdfItem),
                                  subtitle: `${activeProfile.fullName} — PDF`,
                                  attachment: pdfItem,
                                })
                              }
                            >
                              <Text style={styles.smallBtnText}>View</Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      ))
                    )}
                    <Text style={[styles.infoLine, { marginTop: 8 }]}>
                      Permissions:{' '}
                      {[
                        activeProfile.permissions.canAddEntry
                          ? 'Add Entry'
                          : null,
                        activeProfile.permissions.canCreateCategory
                          ? 'Create Category'
                          : null,
                        activeProfile.permissions.canDeleteEntry
                          ? 'Delete Entry'
                          : null,
                      ]
                        .filter(Boolean)
                        .join(', ') || 'View Only'}
                    </Text>
                  </>
                )}

                {role === 'admin' && (
                  <>
                    <View style={styles.changePassCard}>
                      <Text style={styles.myStatsHeading}>
                        Admin Password (View & Change)
                      </Text>
                      <Text style={styles.infoLine}>
                        Username: {adminCreds.username} | Password:{' '}
                        {adminCreds.password}
                      </Text>

                      {adminPassError ? (
                        <Text style={styles.errorText}>{adminPassError}</Text>
                      ) : null}
                      {adminPassMsg ? (
                        <Text style={styles.successText}>{adminPassMsg}</Text>
                      ) : null}

                      <Text style={styles.label}>New Admin Password</Text>
                      <TextInput
                        style={styles.input}
                        value={adminNewPassInput}
                        onChangeText={setAdminNewPassInput}
                        placeholder="Naya admin password dalein"
                      />

                      <Text style={styles.label}>Confirm Admin Password</Text>
                      <TextInput
                        style={styles.input}
                        value={adminConfirmPassInput}
                        onChangeText={setAdminConfirmPassInput}
                        placeholder="Naya admin password dobara dalein"
                      />

                      <TouchableOpacity
                        style={styles.primaryBtn}
                        onPress={handleAdminUpdateOwnPassword}
                      >
                        <Text style={styles.primaryBtnText}>
                          Update Admin Password
                        </Text>
                      </TouchableOpacity>
                    </View>

                    <View style={styles.changePassCard}>
                      <Text style={styles.myStatsHeading}>
                        Trusty Password (View & Change)
                      </Text>

                      {trusties.length === 0 ? (
                        <Text style={styles.recordSub}>
                          Abhi koi Trusty add nahi hua hai.
                        </Text>
                      ) : (
                        <>
                          <Text style={styles.label}>Select Trusty</Text>
                          <View style={styles.chipRow}>
                            {trusties.map((t) => (
                              <TouchableOpacity
                                key={t.id}
                                style={[
                                  styles.choiceChip,
                                  selectedTrustyPassId === t.id &&
                                    styles.choiceChipActive,
                                ]}
                                onPress={() => {
                                  setSelectedTrustyPassId(t.id);
                                  setTrustyPassMsg('');
                                  setTrustyPassError('');
                                }}
                              >
                                <Text
                                  style={[
                                    styles.choiceChipText,
                                    selectedTrustyPassId === t.id &&
                                      styles.choiceChipTextActive,
                                  ]}
                                >
                                  {t.fullName} (@{t.username})
                                </Text>
                              </TouchableOpacity>
                            ))}
                          </View>

                          {selectedTrustyForPass && (
                            <Text style={styles.infoLine}>
                              Username: @{selectedTrustyForPass.username} |
                              Current Password: {selectedTrustyForPass.password}
                            </Text>
                          )}

                          {trustyPassError ? (
                            <Text style={styles.errorText}>
                              {trustyPassError}
                            </Text>
                          ) : null}
                          {trustyPassMsg ? (
                            <Text style={styles.successText}>
                              {trustyPassMsg}
                            </Text>
                          ) : null}

                          <Text style={styles.label}>New Trusty Password</Text>
                          <TextInput
                            style={styles.input}
                            value={trustyNewPassInput}
                            onChangeText={setTrustyNewPassInput}
                            placeholder="Selected trusty ke liye naya password"
                          />

                          <TouchableOpacity
                            style={styles.primaryBtn}
                            onPress={handleAdminChangeTrustyPassword}
                          >
                            <Text style={styles.primaryBtnText}>
                              Update Trusty Password
                            </Text>
                          </TouchableOpacity>
                        </>
                      )}
                    </View>

                    <View style={styles.changePassCard}>
                      <Text style={styles.myStatsHeading}>
                        User Password (View & Change)
                      </Text>

                      {users.length === 0 ? (
                        <Text style={styles.recordSub}>
                          Abhi koi User add nahi hua hai.
                        </Text>
                      ) : (
                        <>
                          <Text style={styles.label}>Select User</Text>
                          <View style={styles.chipRow}>
                            {users.map((u) => (
                              <TouchableOpacity
                                key={u.id}
                                style={[
                                  styles.choiceChip,
                                  selectedUserPassId === u.id &&
                                    styles.choiceChipActive,
                                ]}
                                onPress={() => {
                                  setSelectedUserPassId(u.id);
                                  setUserPassMsg('');
                                  setUserPassError('');
                                }}
                              >
                                <Text
                                  style={[
                                    styles.choiceChipText,
                                    selectedUserPassId === u.id &&
                                      styles.choiceChipTextActive,
                                  ]}
                                >
                                  {u.fullName} (@{u.username})
                                </Text>
                              </TouchableOpacity>
                            ))}
                          </View>

                          {selectedUserForPass && (
                            <Text style={styles.infoLine}>
                              Username: @{selectedUserForPass.username} |
                              Current Password: {selectedUserForPass.password}
                            </Text>
                          )}

                          {userPassError ? (
                            <Text style={styles.errorText}>{userPassError}</Text>
                          ) : null}
                          {userPassMsg ? (
                            <Text style={styles.successText}>
                              {userPassMsg}
                            </Text>
                          ) : null}

                          <Text style={styles.label}>New User Password</Text>
                          <TextInput
                            style={styles.input}
                            value={userNewPassInput}
                            onChangeText={setUserNewPassInput}
                            placeholder="Selected user ke liye naya password"
                          />

                          <TouchableOpacity
                            style={styles.primaryBtn}
                            onPress={handleAdminChangeUserPassword}
                          >
                            <Text style={styles.primaryBtnText}>
                              Update User Password
                            </Text>
                          </TouchableOpacity>
                        </>
                      )}
                    </View>
                  </>
                )}

                <View style={styles.backupCard}>
                  <Text style={styles.myStatsHeading}>
                    Local Storage JSON Backup
                  </Text>
                  <Text style={styles.recordSub}>
                    Entries ({entries.length}), Docs ({documents.length}),
                    Beneficiaries ({beneficiaries.length}), Users (
                    {users.length}), Trusties ({trusties.length}), Chat (
                    {chatMessages.length}) ka full JSON backup export karein.
                  </Text>

                  {backupError ? (
                    <Text style={[styles.errorText, { marginTop: 8 }]}>
                      {backupError}
                    </Text>
                  ) : null}
                  {backupMsg ? (
                    <Text style={[styles.successText, { marginTop: 8 }]}>
                      {backupMsg}
                    </Text>
                  ) : null}

                  <TouchableOpacity
                    style={[
                      styles.primaryBtn,
                      exportingBackup && { opacity: 0.6 },
                    ]}
                    disabled={exportingBackup}
                    onPress={() => {
                      void handleExportJsonBackup();
                    }}
                  >
                    <Text style={styles.primaryBtnText}>
                      {exportingBackup
                        ? 'Exporting Backup...'
                        : '⬇ Export JSON Backup'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* Admin: Create User */}
            {role === 'admin' && accountTab === 'createUser' && (
              <View style={{ marginTop: 6 }}>
                {createUserMsg ? (
                  <Text style={styles.successText}>{createUserMsg}</Text>
                ) : null}

                <Text style={styles.label}>User Profile Photo</Text>
                <View style={styles.profilePhotoBox}>
                  {profilePhotoUri ? (
                    <Image
                      source={{ uri: profilePhotoUri }}
                      style={styles.profileAvatarPreview}
                    />
                  ) : (
                    <View style={styles.profileAvatarPlaceholder}>
                      <Text style={styles.avatarPlaceholderText}>Photo</Text>
                    </View>
                  )}
                  <View style={{ flex: 1, gap: 6 }}>
                    <TouchableOpacity
                      style={styles.uploadBtn}
                      onPress={() =>
                        promptProfilePhoto(
                          'User Profile Photo',
                          setProfilePhotoUri
                        )
                      }
                    >
                      <Text style={styles.uploadBtnText}>
                        {profilePhotoUri ? 'Change Photo' : '📷 Upload Photo'}
                      </Text>
                    </TouchableOpacity>
                    {profilePhotoUri && (
                      <TouchableOpacity
                        style={styles.smallDangerBtn}
                        onPress={() =>
                          confirmRemoveAction('User Profile Photo', () =>
                            setProfilePhotoUri(undefined)
                          )
                        }
                      >
                        <Text style={styles.smallDangerText}>Remove Photo</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>

                <Text style={styles.label}>Document Title</Text>
                <TextInput
                  style={styles.input}
                  value={userDocTitleInput}
                  onChangeText={setUserDocTitleInput}
                  placeholder="Document ka naam / title likhein"
                />

                <Text style={styles.label}>
                  User Documents (PDF — Multiple Allowed)
                </Text>
                <TouchableOpacity
                  style={styles.uploadBtn}
                  onPress={() =>
                    void addPdfWithTitleToList(
                      userDocTitleInput,
                      (file) => setUserPdfDocs((prev) => [...prev, file]),
                      () => setUserDocTitleInput('')
                    )
                  }
                >
                  <Text style={styles.uploadBtnText}>
                    📄 + Add PDF ({userPdfDocs.length})
                  </Text>
                </TouchableOpacity>
                {userPdfDocs.map((pdfItem, idx) => (
                  <View
                    key={`${pdfItem.uri}-${idx}`}
                    style={styles.pdfChipRow}
                  >
                    <Text style={styles.fileTag} numberOfLines={1}>
                      Title: {getFileDisplayTitle(pdfItem)}
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      <TouchableOpacity
                        style={styles.smallBtn}
                        onPress={() => {
                          void downloadFileToLocalStorage(pdfItem);
                        }}
                      >
                        <Text style={styles.smallBtnText}>Download</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.smallBtn}
                        onPress={() =>
                          void handleViewAttachment({
                            title: getFileDisplayTitle(pdfItem),
                            subtitle: 'User Document (Draft)',
                            attachment: pdfItem,
                            onDelete: () =>
                              setUserPdfDocs((prev) =>
                                prev.filter((_, i) => i !== idx)
                              ),
                          })
                        }
                      >
                        <Text style={styles.smallBtnText}>View</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.smallDangerBtn}
                        onPress={() =>
                          confirmRemoveAction(
                            getFileDisplayTitle(pdfItem),
                            () =>
                              setUserPdfDocs((prev) =>
                                prev.filter((_, i) => i !== idx)
                              )
                          )
                        }
                      >
                        <Text style={styles.smallDangerText}>Remove</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}

                <Text style={styles.label}>First Name</Text>
                <TextInput
                  style={styles.input}
                  value={firstName}
                  onChangeText={setFirstName}
                  placeholder="First name"
                />

                <Text style={styles.label}>Middle Name</Text>
                <TextInput
                  style={styles.input}
                  value={middleName}
                  onChangeText={setMiddleName}
                  placeholder="Middle name (optional)"
                />

                <Text style={styles.label}>Last Name</Text>
                <TextInput
                  style={styles.input}
                  value={lastName}
                  onChangeText={setLastName}
                  placeholder="Last name (optional)"
                />

                <Text style={styles.label}>Username</Text>
                <TextInput
                  style={styles.input}
                  value={username}
                  onChangeText={setUsername}
                  placeholder="Login username"
                  autoCapitalize="none"
                />

                <Text style={styles.label}>Password</Text>
                <TextInput
                  style={styles.input}
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Login password"
                />

                <Text style={styles.label}>Contact Number</Text>
                <TextInput
                  style={styles.input}
                  value={contactNumber}
                  onChangeText={setContactNumber}
                  placeholder="Primary mobile number"
                  keyboardType="phone-pad"
                />

                <Text style={styles.label}>Alternate Number</Text>
                <TextInput
                  style={styles.input}
                  value={alternateNumber}
                  onChangeText={setAlternateNumber}
                  placeholder="Alternate mobile number"
                  keyboardType="phone-pad"
                />

                <Text style={styles.label}>Email Address</Text>
                <TextInput
                  style={styles.input}
                  value={email}
                  onChangeText={setEmail}
                  placeholder="user@example.com"
                  keyboardType="email-address"
                  autoCapitalize="none"
                />

                <Text style={styles.label}>Residential Address</Text>
                <TextInput
                  style={styles.input}
                  value={residentialAddress}
                  onChangeText={setResidentialAddress}
                  placeholder="Full residential address"
                />

                <Text style={styles.label}>PAN Number</Text>
                <TextInput
                  style={styles.input}
                  value={panNumber}
                  onChangeText={setPanNumber}
                  placeholder="e.g. ABCDE1234F"
                  autoCapitalize="characters"
                />

                <Text style={styles.label}>Aadhaar Number</Text>
                <TextInput
                  style={styles.input}
                  value={aadhaarNumber}
                  onChangeText={setAadhaarNumber}
                  placeholder="12-digit Aadhaar number"
                  keyboardType="numeric"
                />

                <Text style={styles.label}>Blood Group</Text>
                <View style={styles.chipRow}>
                  {BLOOD_GROUPS.map((bg) => (
                    <TouchableOpacity
                      key={bg}
                      style={[
                        styles.choiceChip,
                        bloodGroup === bg && styles.choiceChipActive,
                      ]}
                      onPress={() => setBloodGroup(bg)}
                    >
                      <Text
                        style={[
                          styles.choiceChipText,
                          bloodGroup === bg && styles.choiceChipTextActive,
                        ]}
                      >
                        {bg}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={styles.label}>Account Status</Text>
                <View style={styles.chipRow}>
                  {(['active', 'inactive'] as const).map((st) => (
                    <TouchableOpacity
                      key={st}
                      style={[
                        styles.choiceChip,
                        status === st && styles.choiceChipActive,
                      ]}
                      onPress={() => setStatus(st)}
                    >
                      <Text
                        style={[
                          styles.choiceChipText,
                          status === st && styles.choiceChipTextActive,
                        ]}
                      >
                        {st.toUpperCase()}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={styles.label}>User Permissions</Text>
                <View style={styles.chipRow}>
                  <TouchableOpacity
                    style={[
                      styles.choiceChip,
                      permAddEntry && styles.choiceChipActive,
                    ]}
                    onPress={() => setPermAddEntry((p) => !p)}
                  >
                    <Text
                      style={[
                        styles.choiceChipText,
                        permAddEntry && styles.choiceChipTextActive,
                      ]}
                    >
                      Add Entry
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.choiceChip,
                      permCreateCategory && styles.choiceChipActive,
                    ]}
                    onPress={() => setPermCreateCategory((p) => !p)}
                  >
                    <Text
                      style={[
                        styles.choiceChipText,
                        permCreateCategory && styles.choiceChipTextActive,
                      ]}
                    >
                      Create Category
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.choiceChip,
                      permDeleteEntry && styles.choiceChipActive,
                    ]}
                    onPress={() => setPermDeleteEntry((p) => !p)}
                  >
                    <Text
                      style={[
                        styles.choiceChipText,
                        permDeleteEntry && styles.choiceChipTextActive,
                      ]}
                    >
                      Delete Entry
                    </Text>
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={handleCreateUser}
                >
                  <Text style={styles.primaryBtnText}>
                    Save User & Details
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Admin: Users Details List */}
            {role === 'admin' && accountTab === 'userList' && (
              <View style={{ marginTop: 6 }}>
                {users.length === 0 ? (
                  <Text style={styles.hintText}>Koi user nahi bana hai.</Text>
                ) : (
                  users.map((u) => (
                    <View key={u.id} style={styles.recordItem}>
                      {u.profilePhotoUri ? (
                        <Image
                          source={{ uri: u.profilePhotoUri }}
                          style={styles.userListAvatar}
                        />
                      ) : (
                        <View style={styles.userListAvatarFallback}>
                          <Text style={styles.avatarPlaceholderText}>
                            {u.fullName.slice(0, 1).toUpperCase()}
                          </Text>
                        </View>
                      )}
                      <View style={{ flex: 1 }}>
                        <Text style={styles.recordTitle}>
                          {u.fullName} (@{u.username})
                        </Text>
                        <Text style={styles.recordSub}>
                          Contact: {u.contactNumber || '-'} | Blood:{' '}
                          {u.bloodGroup || '-'}
                        </Text>
                        <Text style={styles.recordSub}>
                          Pass: {u.password} | {u.status.toUpperCase()} | Docs:{' '}
                          {u.userDocuments.length}
                        </Text>
                        {u.userDocuments.map((pdfItem, idx) => (
                          <View
                            key={`${pdfItem.uri}-${idx}`}
                            style={styles.pdfChipRow}
                          >
                            <Text style={styles.fileTag} numberOfLines={1}>
                              Title: {getFileDisplayTitle(pdfItem)}
                            </Text>
                            <View style={{ flexDirection: 'row', gap: 6 }}>
                              <TouchableOpacity
                                style={styles.smallBtn}
                                onPress={() => {
                                  void downloadFileToLocalStorage(pdfItem);
                                }}
                              >
                                <Text style={styles.smallBtnText}>
                                  Download
                                </Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={styles.smallBtn}
                                onPress={() =>
                                  void handleViewAttachment({
                                    title: getFileDisplayTitle(pdfItem),
                                    subtitle: `User: ${u.fullName} (@${u.username})`,
                                    attachment: pdfItem,
                                    onDelete: () =>
                                      removePersonPdfAtIndex('User', u.id, idx),
                                  })
                                }
                              >
                                <Text style={styles.smallBtnText}>View</Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={styles.smallDangerBtn}
                                onPress={() =>
                                  confirmRemoveAction(
                                    getFileDisplayTitle(pdfItem),
                                    () =>
                                      removePersonPdfAtIndex('User', u.id, idx)
                                  )
                                }
                              >
                                <Text style={styles.smallDangerText}>
                                  Remove
                                </Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        ))}
                        <View style={[styles.chipRow, { marginTop: 6 }]}>
                          <TouchableOpacity
                            style={styles.smallBtn}
                            onPress={() =>
                              setSelectedPersonDetail({
                                roleLabel: 'User',
                                profile: u,
                              })
                            }
                          >
                            <Text style={styles.smallBtnText}>Details</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={styles.smallBtn}
                            onPress={() =>
                              toggleUserPermission(u.id, 'canAddEntry')
                            }
                          >
                            <Text style={styles.smallBtnText}>
                              Add:{u.permissions.canAddEntry ? 'ON' : 'OFF'}
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={styles.smallBtn}
                            onPress={() =>
                              toggleUserPermission(u.id, 'canCreateCategory')
                            }
                          >
                            <Text style={styles.smallBtnText}>
                              Cat:{u.permissions.canCreateCategory ? 'ON' : 'OFF'}
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={styles.smallBtn}
                            onPress={() =>
                              toggleUserPermission(u.id, 'canDeleteEntry')
                            }
                          >
                            <Text style={styles.smallBtnText}>
                              Del:{u.permissions.canDeleteEntry ? 'ON' : 'OFF'}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                      <View style={{ gap: 6 }}>
                        <TouchableOpacity
                          style={styles.smallBtn}
                          onPress={() => toggleUserStatus(u.id)}
                        >
                          <Text style={styles.smallBtnText}>
                            {u.status === 'active' ? 'Block' : 'Activate'}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.smallDangerBtn}
                          onPress={() =>
                            confirmRemoveAction(u.fullName, () =>
                              deleteUser(u.id)
                            )
                          }
                        >
                          <Text style={styles.smallDangerText}>Delete</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))
                )}
              </View>
            )}

            {/* Admin Only: Create Trusty */}
            {role === 'admin' && accountTab === 'createTrusty' && (
              <View style={{ marginTop: 6 }}>
                {createTrustyMsg ? (
                  <Text style={[styles.successText, { marginTop: 8 }]}>
                    {createTrustyMsg}
                  </Text>
                ) : null}

                <Text style={styles.label}>Trusty Profile Photo</Text>
                <View style={styles.profilePhotoBox}>
                  {tProfilePhotoUri ? (
                    <Image
                      source={{ uri: tProfilePhotoUri }}
                      style={styles.profileAvatarPreview}
                    />
                  ) : (
                    <View style={styles.profileAvatarPlaceholder}>
                      <Text style={styles.avatarPlaceholderText}>Photo</Text>
                    </View>
                  )}
                  <View style={{ flex: 1, gap: 6 }}>
                    <TouchableOpacity
                      style={styles.uploadBtn}
                      onPress={() =>
                        promptProfilePhoto(
                          'Trusty Profile Photo',
                          setTProfilePhotoUri
                        )
                      }
                    >
                      <Text style={styles.uploadBtnText}>
                        {tProfilePhotoUri ? 'Change Photo' : '📷 Upload Photo'}
                      </Text>
                    </TouchableOpacity>
                    {tProfilePhotoUri && (
                      <TouchableOpacity
                        style={styles.smallDangerBtn}
                        onPress={() =>
                          confirmRemoveAction('Trusty Profile Photo', () =>
                            setTProfilePhotoUri(undefined)
                          )
                        }
                      >
                        <Text style={styles.smallDangerText}>Remove Photo</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>

                <Text style={styles.label}>Document Title</Text>
                <TextInput
                  style={styles.input}
                  value={trustyDocTitleInput}
                  onChangeText={setTrustyDocTitleInput}
                  placeholder="Document ka naam / title likhein"
                />

                <Text style={styles.label}>
                  Trusty Documents (PDF — Multiple Allowed)
                </Text>
                <TouchableOpacity
                  style={styles.uploadBtn}
                  onPress={() =>
                    void addPdfWithTitleToList(
                      trustyDocTitleInput,
                      (file) => setTrustyPdfDocs((prev) => [...prev, file]),
                      () => setTrustyDocTitleInput('')
                    )
                  }
                >
                  <Text style={styles.uploadBtnText}>
                    📄 + Add PDF ({trustyPdfDocs.length})
                  </Text>
                </TouchableOpacity>
                {trustyPdfDocs.map((pdfItem, idx) => (
                  <View
                    key={`${pdfItem.uri}-${idx}`}
                    style={styles.pdfChipRow}
                  >
                    <Text style={styles.fileTag} numberOfLines={1}>
                      Title: {getFileDisplayTitle(pdfItem)}
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      <TouchableOpacity
                        style={styles.smallBtn}
                        onPress={() => {
                          void downloadFileToLocalStorage(pdfItem);
                        }}
                      >
                        <Text style={styles.smallBtnText}>Download</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.smallBtn}
                        onPress={() =>
                          void handleViewAttachment({
                            title: getFileDisplayTitle(pdfItem),
                            subtitle: 'Trusty Document (Draft)',
                            attachment: pdfItem,
                            onDelete: () =>
                              setTrustyPdfDocs((prev) =>
                                prev.filter((_, i) => i !== idx)
                              ),
                          })
                        }
                      >
                        <Text style={styles.smallBtnText}>View</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.smallDangerBtn}
                        onPress={() =>
                          confirmRemoveAction(
                            getFileDisplayTitle(pdfItem),
                            () =>
                              setTrustyPdfDocs((prev) =>
                                prev.filter((_, i) => i !== idx)
                              )
                          )
                        }
                      >
                        <Text style={styles.smallDangerText}>Remove</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}

                <Text style={styles.label}>First Name</Text>
                <TextInput
                  style={styles.input}
                  value={tFirstName}
                  onChangeText={setTFirstName}
                  placeholder="Trusty first name"
                />

                <Text style={styles.label}>Middle Name</Text>
                <TextInput
                  style={styles.input}
                  value={tMiddleName}
                  onChangeText={setTMiddleName}
                  placeholder="Middle name (optional)"
                />

                <Text style={styles.label}>Last Name</Text>
                <TextInput
                  style={styles.input}
                  value={tLastName}
                  onChangeText={setTLastName}
                  placeholder="Last name (optional)"
                />

                <Text style={styles.label}>Trusty Username</Text>
                <TextInput
                  style={styles.input}
                  value={tUsername}
                  onChangeText={setTUsername}
                  placeholder="Trusty login username"
                  autoCapitalize="none"
                />

                <Text style={styles.label}>Trusty Password</Text>
                <TextInput
                  style={styles.input}
                  value={tPassword}
                  onChangeText={setTPassword}
                  placeholder="Trusty login password"
                />

                <Text style={styles.label}>Contact Number</Text>
                <TextInput
                  style={styles.input}
                  value={tContactNumber}
                  onChangeText={setTContactNumber}
                  placeholder="Primary mobile number"
                  keyboardType="phone-pad"
                />

                <Text style={styles.label}>Alternate Number</Text>
                <TextInput
                  style={styles.input}
                  value={tAlternateNumber}
                  onChangeText={setTAlternateNumber}
                  placeholder="Alternate mobile number"
                  keyboardType="phone-pad"
                />

                <Text style={styles.label}>Email Address</Text>
                <TextInput
                  style={styles.input}
                  value={tEmail}
                  onChangeText={setTEmail}
                  placeholder="trusty@example.com"
                  keyboardType="email-address"
                  autoCapitalize="none"
                />

                <Text style={styles.label}>Residential Address</Text>
                <TextInput
                  style={styles.input}
                  value={tResidentialAddress}
                  onChangeText={setTResidentialAddress}
                  placeholder="Full residential address"
                />

                <Text style={styles.label}>PAN Number</Text>
                <TextInput
                  style={styles.input}
                  value={tPanNumber}
                  onChangeText={setTPanNumber}
                  placeholder="e.g. ABCDE1234F"
                  autoCapitalize="characters"
                />

                <Text style={styles.label}>Aadhaar Number</Text>
                <TextInput
                  style={styles.input}
                  value={tAadhaarNumber}
                  onChangeText={setTAadhaarNumber}
                  placeholder="12-digit Aadhaar number"
                  keyboardType="numeric"
                />

                <Text style={styles.label}>Blood Group</Text>
                <View style={styles.chipRow}>
                  {BLOOD_GROUPS.map((bg) => (
                    <TouchableOpacity
                      key={bg}
                      style={[
                        styles.choiceChip,
                        tBloodGroup === bg && styles.choiceChipActive,
                      ]}
                      onPress={() => setTBloodGroup(bg)}
                    >
                      <Text
                        style={[
                          styles.choiceChipText,
                          tBloodGroup === bg && styles.choiceChipTextActive,
                        ]}
                      >
                        {bg}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={styles.label}>Trusty Permissions</Text>
                <View style={styles.chipRow}>
                  <TouchableOpacity
                    style={[
                      styles.choiceChip,
                      tPermAddEntry && styles.choiceChipActive,
                    ]}
                    onPress={() => setTPermAddEntry((p) => !p)}
                  >
                    <Text
                      style={[
                        styles.choiceChipText,
                        tPermAddEntry && styles.choiceChipTextActive,
                      ]}
                    >
                      Add Entry
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.choiceChip,
                      tPermCreateCategory && styles.choiceChipActive,
                    ]}
                    onPress={() => setTPermCreateCategory((p) => !p)}
                  >
                    <Text
                      style={[
                        styles.choiceChipText,
                        tPermCreateCategory && styles.choiceChipTextActive,
                      ]}
                    >
                      Create Category
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.choiceChip,
                      tPermDeleteEntry && styles.choiceChipActive,
                    ]}
                    onPress={() => setTPermDeleteEntry((p) => !p)}
                  >
                    <Text
                      style={[
                        styles.choiceChipText,
                        tPermDeleteEntry && styles.choiceChipTextActive,
                      ]}
                    >
                      Delete Entry
                    </Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.label}>Trusty Login Access Status</Text>
                <View style={styles.chipRow}>
                  {(['active', 'inactive'] as const).map((st) => (
                    <TouchableOpacity
                      key={st}
                      style={[
                        styles.choiceChip,
                        tStatus === st && styles.choiceChipActive,
                      ]}
                      onPress={() => setTStatus(st)}
                    >
                      <Text
                        style={[
                          styles.choiceChipText,
                          tStatus === st && styles.choiceChipTextActive,
                        ]}
                      >
                        {st === 'active'
                          ? 'ACTIVE (ACCESS ON)'
                          : 'INACTIVE (BLOCKED)'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={handleCreateTrusty}
                >
                  <Text style={styles.primaryBtnText}>
                    Save Trusty Details & Grant Login
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Admin Only: Trusty Details List */}
            {role === 'admin' && accountTab === 'trustyList' && (
              <View style={{ marginTop: 6 }}>
                {trusties.length === 0 ? (
                  <Text style={styles.hintText}>
                    Abhi koi Trusty add nahi hua hai.
                  </Text>
                ) : (
                  trusties.map((t) => (
                    <View key={t.id} style={styles.recordItem}>
                      {t.profilePhotoUri ? (
                        <Image
                          source={{ uri: t.profilePhotoUri }}
                          style={styles.userListAvatar}
                        />
                      ) : (
                        <View style={styles.userListAvatarFallback}>
                          <Text style={styles.avatarPlaceholderText}>
                            {t.fullName.slice(0, 1).toUpperCase()}
                          </Text>
                        </View>
                      )}
                      <View style={{ flex: 1 }}>
                        <Text style={styles.recordTitle}>
                          {t.fullName} (@{t.username})
                        </Text>
                        <Text style={styles.recordSub}>
                          Contact: {t.contactNumber || '-'} | Blood:{' '}
                          {t.bloodGroup || '-'}
                        </Text>
                        <Text style={styles.recordSub}>
                          Pass: {t.password} | {t.status.toUpperCase()} | Docs:{' '}
                          {t.userDocuments.length}
                        </Text>
                        {t.userDocuments.map((pdfItem, idx) => (
                          <View
                            key={`${pdfItem.uri}-${idx}`}
                            style={styles.pdfChipRow}
                          >
                            <Text style={styles.fileTag} numberOfLines={1}>
                              Title: {getFileDisplayTitle(pdfItem)}
                            </Text>
                            <View style={{ flexDirection: 'row', gap: 6 }}>
                              <TouchableOpacity
                                style={styles.smallBtn}
                                onPress={() => {
                                  void downloadFileToLocalStorage(pdfItem);
                                }}
                              >
                                <Text style={styles.smallBtnText}>
                                  Download
                                </Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={styles.smallBtn}
                                onPress={() =>
                                  void handleViewAttachment({
                                    title: getFileDisplayTitle(pdfItem),
                                    subtitle: `Trusty: ${t.fullName} (@${t.username})`,
                                    attachment: pdfItem,
                                    onDelete: () =>
                                      removePersonPdfAtIndex('Trusty', t.id, idx),
                                  })
                                }
                              >
                                <Text style={styles.smallBtnText}>View</Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={styles.smallDangerBtn}
                                onPress={() =>
                                  confirmRemoveAction(
                                    getFileDisplayTitle(pdfItem),
                                    () =>
                                      removePersonPdfAtIndex('Trusty', t.id, idx)
                                  )
                                }
                              >
                                <Text style={styles.smallDangerText}>
                                  Remove
                                </Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        ))}
                        <View style={[styles.chipRow, { marginTop: 6 }]}>
                          <TouchableOpacity
                            style={styles.smallBtn}
                            onPress={() =>
                              setSelectedPersonDetail({
                                roleLabel: 'Trusty',
                                profile: t,
                              })
                            }
                          >
                            <Text style={styles.smallBtnText}>Details</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={styles.smallBtn}
                            onPress={() =>
                              toggleTrustyPermission(t.id, 'canAddEntry')
                            }
                          >
                            <Text style={styles.smallBtnText}>
                              Add:{t.permissions.canAddEntry ? 'ON' : 'OFF'}
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={styles.smallBtn}
                            onPress={() =>
                              toggleTrustyPermission(t.id, 'canCreateCategory')
                            }
                          >
                            <Text style={styles.smallBtnText}>
                              Cat:{t.permissions.canCreateCategory ? 'ON' : 'OFF'}
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={styles.smallBtn}
                            onPress={() =>
                              toggleTrustyPermission(t.id, 'canDeleteEntry')
                            }
                          >
                            <Text style={styles.smallBtnText}>
                              Del:{t.permissions.canDeleteEntry ? 'ON' : 'OFF'}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                      <View style={{ gap: 6 }}>
                        <TouchableOpacity
                          style={styles.smallBtn}
                          onPress={() => toggleTrustyStatus(t.id)}
                        >
                          <Text style={styles.smallBtnText}>
                            {t.status === 'active' ? 'Block' : 'Activate'}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.smallDangerBtn}
                          onPress={() =>
                            confirmRemoveAction(t.fullName, () =>
                              deleteTrusty(t.id)
                            )
                          }
                        >
                          <Text style={styles.smallDangerText}>Delete</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))
                )}
              </View>
            )}
          </ScrollView>
        </View>
      )}

      {/* Fixed Bottom Bar */}
      {role && (
        <View
          style={[
            styles.bottomBar,
            {
              height: bottomBarHeight + bottomInset,
              paddingBottom: bottomInset,
            },
          ]}
        >
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.bottomScrollRow}
          >
            <TouchableOpacity
              style={[
                styles.bottomCompactBtn,
                styles.bottomCategoryBtn,
                bottomDrawer === 'category' && styles.bottomActiveBtn,
                !canCreateCategory && { opacity: 0.5 },
              ]}
              onPress={() => toggleBottomDrawer('category')}
            >
              <Text style={styles.bottomCompactBtnText}>+ Category</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.bottomCompactBtn,
                styles.bottomDocBtn,
                bottomDrawer === 'document' && styles.bottomActiveBtn,
              ]}
              onPress={() => toggleBottomDrawer('document')}
            >
              <Text style={styles.bottomCompactBtnText}>+ Add Document</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.bottomCompactBtn,
                styles.bottomBenBtn,
                bottomDrawer === 'beneficiary' && styles.bottomActiveBtn,
              ]}
              onPress={() => toggleBottomDrawer('beneficiary')}
            >
              <Text style={styles.bottomCompactDarkText}>Beneficiary</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.bottomCompactBtn,
                styles.bottomChatBtn,
                bottomDrawer === 'chat' && styles.bottomActiveBtn,
              ]}
              onPress={() => toggleBottomDrawer('chat')}
            >
              <Text style={styles.bottomCompactBtnText}>
                Chat{totalUnreadChats > 0 ? ` (${totalUnreadChats})` : ''}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.bottomCompactBtn,
                styles.bottomAccountBtn,
                bottomDrawer === 'account' && styles.bottomActiveBtn,
              ]}
              onPress={() => toggleBottomDrawer('account')}
            >
              <Text style={styles.bottomCompactDarkText}>Account</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      )}

      {/* User / Trusty Full Profile Details Modal */}
      <Modal
        visible={Boolean(selectedPersonDetail)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedPersonDetail(null)}
      >
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {selectedPersonDetail?.roleLabel || 'User'} Profile Details
            </Text>
            {selectedPersonDetail && (
              <ScrollView style={{ maxHeight: 440 }}>
                <View style={{ alignItems: 'center', marginBottom: 10 }}>
                  {selectedPersonDetail.profile.profilePhotoUri ? (
                    <Image
                      source={{
                        uri: selectedPersonDetail.profile.profilePhotoUri,
                      }}
                      style={styles.detailModalAvatar}
                    />
                  ) : (
                    <View style={styles.detailModalAvatarFallback}>
                      <Text style={styles.avatarPlaceholderText}>
                        {selectedPersonDetail.profile.fullName
                          .slice(0, 1)
                          .toUpperCase()}
                      </Text>
                    </View>
                  )}
                </View>

                <Text style={styles.infoLine}>
                  First Name: {selectedPersonDetail.profile.firstName || '-'}
                </Text>
                <Text style={styles.infoLine}>
                  Middle Name: {selectedPersonDetail.profile.middleName || '-'}
                </Text>
                <Text style={styles.infoLine}>
                  Last Name: {selectedPersonDetail.profile.lastName || '-'}
                </Text>
                <Text style={styles.infoLine}>
                  Username: @{selectedPersonDetail.profile.username}
                </Text>
                <Text style={styles.infoLine}>
                  Password: {selectedPersonDetail.profile.password}
                </Text>
                <Text style={styles.infoLine}>
                  Contact Number:{' '}
                  {selectedPersonDetail.profile.contactNumber || '-'}
                </Text>
                <Text style={styles.infoLine}>
                  Alternate Number:{' '}
                  {selectedPersonDetail.profile.alternateNumber || '-'}
                </Text>
                <Text style={styles.infoLine}>
                  Email Address: {selectedPersonDetail.profile.email || '-'}
                </Text>
                <Text style={styles.infoLine}>
                  Residential Address:{' '}
                  {selectedPersonDetail.profile.residentialAddress || '-'}
                </Text>
                <Text style={styles.infoLine}>
                  PAN Number: {selectedPersonDetail.profile.panNumber || '-'}
                </Text>
                <Text style={styles.infoLine}>
                  Aadhaar: [Aadhaar Redacted]
                </Text>
                <Text style={styles.infoLine}>
                  Blood Group: {selectedPersonDetail.profile.bloodGroup || '-'}
                </Text>
                <Text style={styles.infoLine}>
                  Documents ({selectedPersonDetail.profile.userDocuments.length}):
                </Text>
                {selectedPersonDetail.profile.userDocuments.length === 0 ? (
                  <Text style={styles.recordSub}>Koi document nahi.</Text>
                ) : (
                  selectedPersonDetail.profile.userDocuments.map(
                    (pdfItem, idx) => (
                      <View
                        key={`${pdfItem.uri}-${idx}`}
                        style={styles.pdfChipRow}
                      >
                        <Text style={styles.fileTag} numberOfLines={1}>
                          Title: {getFileDisplayTitle(pdfItem)}
                        </Text>
                        <View style={{ flexDirection: 'row', gap: 6 }}>
                          <TouchableOpacity
                            style={styles.smallBtn}
                            onPress={() => {
                              void downloadFileToLocalStorage(pdfItem);
                            }}
                          >
                            <Text style={styles.smallBtnText}>Download</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={styles.smallBtn}
                            onPress={() =>
                              void handleViewAttachment({
                                title: getFileDisplayTitle(pdfItem),
                                subtitle: `${selectedPersonDetail.roleLabel}: ${selectedPersonDetail.profile.fullName}`,
                                attachment: pdfItem,
                                onDelete: () =>
                                  removePersonPdfAtIndex(
                                    selectedPersonDetail.roleLabel,
                                    selectedPersonDetail.profile.id,
                                    idx
                                  ),
                              })
                            }
                          >
                            <Text style={styles.smallBtnText}>View</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    )
                  )
                )}
                <Text style={[styles.infoLine, { marginTop: 8 }]}>
                  Status: {selectedPersonDetail.profile.status.toUpperCase()}
                </Text>
                <Text style={styles.infoLine}>
                  Permissions:{' '}
                  {[
                    selectedPersonDetail.profile.permissions.canAddEntry
                      ? 'Add Entry'
                      : null,
                    selectedPersonDetail.profile.permissions.canCreateCategory
                      ? 'Create Category'
                      : null,
                    selectedPersonDetail.profile.permissions.canDeleteEntry
                      ? 'Delete Entry'
                      : null,
                  ]
                    .filter(Boolean)
                    .join(', ') || 'None'}
                </Text>
              </ScrollView>
            )}
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => setSelectedPersonDetail(null)}
            >
              <Text style={styles.primaryBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Receipt Modal */}
      <Modal
        visible={Boolean(selectedReceipt)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedReceipt(null)}
      >
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.bismillahSmall}>
              بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
            </Text>
            <Text style={styles.modalTitle}>AL-IMARAT CHARITABLE TRUST</Text>
            {selectedReceipt && (
              <>
                <Text style={styles.infoLine}>
                  Receipt: {selectedReceipt.receiptNo}
                </Text>
                <Text style={styles.infoLine}>
                  Date & Time: {selectedReceipt.date} •{' '}
                  {selectedReceipt.entryTime || 'Time N/A'}
                </Text>
                <Text style={styles.infoLine}>
                  Type: {selectedReceipt.entryType} (
                  {(selectedReceipt.flowDirection ||
                    getFlowForType(selectedReceipt.entryType, typeFlows)) ===
                  'out'
                    ? '↑ OUT'
                    : '↓ IN'}
                  )
                </Text>
                <Text style={styles.infoLine}>
                  Category: {selectedReceipt.category}
                </Text>
                <Text style={styles.infoLine}>
                  Name: {selectedReceipt.contributor}
                </Text>
                <Text style={styles.infoLine}>
                  By: {selectedReceipt.createdBy}
                </Text>
                {selectedReceipt.note ? (
                  <Text style={styles.infoLine}>
                    Note: {selectedReceipt.note}
                  </Text>
                ) : null}
                <Text style={styles.receiptAmount}>
                  Amount: ₹{selectedReceipt.amount}
                </Text>

                <View style={styles.receiptActionsRow}>
                  {canDeleteEntry && (
                    <TouchableOpacity
                      style={styles.receiptDeleteBtn}
                      onPress={() => confirmDeleteEntry(selectedReceipt)}
                    >
                      <Text style={styles.smallDangerText}>Delete</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    style={[styles.primaryBtn, { flex: 1, marginTop: 0 }]}
                    onPress={() => setSelectedReceipt(null)}
                  >
                    <Text style={styles.primaryBtnText}>Close</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* Full-Size Photo Preview Modal (Pinch Zoom + Download JPG) */}
      <Modal
        visible={isImagePreviewOpen}
        transparent={false}
        animationType="slide"
        onRequestClose={closeAttachmentPreview}
      >
        <View
          style={[
            styles.fullModalPage,
            { paddingTop: topInset, paddingBottom: bottomInset },
          ]}
        >
          <View style={styles.fullModalHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.fullModalTitle} numberOfLines={1}>
                {previewTarget?.title || 'Attachment'}
              </Text>
              {previewTarget?.subtitle ? (
                <Text style={styles.fullModalSub}>{previewTarget.subtitle}</Text>
              ) : null}
            </View>
            <TouchableOpacity
              style={styles.fullCloseBtn}
              onPress={closeAttachmentPreview}
            >
              <Text style={styles.fullCloseText}>✕ Close</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.zoomBar}>
            <TouchableOpacity style={styles.zoomBtn} onPress={handleZoomOut}>
              <Text style={styles.zoomBtnText}>- Zoom Out</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.zoomResetBtn}
              onPress={handleZoomReset}
            >
              <Text style={styles.zoomResetText}>
                {Math.round(zoomScale * 100)}%
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.zoomBtn} onPress={handleZoomIn}>
              <Text style={styles.zoomBtnText}>+ Zoom In</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.zoomViewport}
            contentContainerStyle={styles.zoomContentContainer}
            maximumZoomScale={4}
            minimumZoomScale={1}
            pinchGestureEnabled
            showsHorizontalScrollIndicator={false}
            showsVerticalScrollIndicator={false}
          >
            <ScrollView
              horizontal
              contentContainerStyle={{ alignItems: 'center' }}
              showsHorizontalScrollIndicator={false}
            >
              {previewTarget && (
                <Image
                  source={{ uri: previewTarget.attachment.uri }}
                  style={{
                    width: baseViewerWidth * zoomScale,
                    height: baseViewerHeight * zoomScale,
                  }}
                  resizeMode="contain"
                />
              )}
            </ScrollView>
          </ScrollView>

          <View style={styles.fullModalFooter}>
            {previewTarget?.attachment && (
              <TouchableOpacity
                style={styles.downloadFooterBtn}
                onPress={() => {
                  void downloadImageAsJpg(previewTarget.attachment);
                }}
              >
                <Text style={styles.downloadFooterText}>Download JPG</Text>
              </TouchableOpacity>
            )}
            {previewTarget?.onDelete && (
              <TouchableOpacity
                style={styles.fullDeleteBtn}
                onPress={() => {
                  const action = previewTarget.onDelete;
                  if (!action) return;
                  confirmRemoveAction(previewTarget.attachment.name, action);
                }}
              >
                <Text style={styles.smallDangerText}>Delete</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={[styles.primaryBtn, { flex: 1, marginTop: 0 }]}
              onPress={closeAttachmentPreview}
            >
              <Text style={styles.primaryBtnText}>Done</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* In-App PDF Viewer Modal */}
      <Modal
        visible={isPdfPreviewOpen}
        transparent={false}
        animationType="slide"
        onRequestClose={closeAttachmentPreview}
      >
        <View
          style={[
            styles.fullModalPage,
            { paddingTop: topInset, paddingBottom: bottomInset },
          ]}
        >
          <View style={styles.fullModalHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.fullModalTitle} numberOfLines={1}>
                {previewTarget?.title || 'PDF Document'}
              </Text>
              {previewTarget?.subtitle ? (
                <Text style={styles.fullModalSub}>{previewTarget.subtitle}</Text>
              ) : null}
            </View>
            <TouchableOpacity
              style={styles.fullCloseBtn}
              onPress={closeAttachmentPreview}
            >
              <Text style={styles.fullCloseText}>✕ Close</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.zoomBar}>
            <TouchableOpacity style={styles.zoomBtn} onPress={handleZoomOut}>
              <Text style={styles.zoomBtnText}>- Zoom</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.zoomResetBtn}
              onPress={handleZoomReset}
            >
              <Text style={styles.zoomResetText}>
                {Math.round(zoomScale * 100)}%
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.zoomBtn} onPress={handleZoomIn}>
              <Text style={styles.zoomBtnText}>+ Zoom</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.pageNavBar}>
            <TouchableOpacity
              style={[
                styles.pageNavBtn,
                pdfCurrentPage <= 1 && { opacity: 0.45 },
              ]}
              disabled={pdfCurrentPage <= 1}
              onPress={() => handlePdfPageChange(pdfCurrentPage - 1)}
            >
              <Text style={styles.pageNavBtnText}>◀ Prev Page</Text>
            </TouchableOpacity>

            <Text style={styles.pageCounterText}>
              Page {pdfCurrentPage} / {pdfTotalPages}
            </Text>

            <TouchableOpacity
              style={[
                styles.pageNavBtn,
                pdfCurrentPage >= pdfTotalPages && { opacity: 0.45 },
              ]}
              disabled={pdfCurrentPage >= pdfTotalPages}
              onPress={() => handlePdfPageChange(pdfCurrentPage + 1)}
            >
              <Text style={styles.pageNavBtnText}>Next Page ▶</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.pdfCanvasContainer}>
            {pdfLoading || !pdfResolvedUri ? (
              <ActivityIndicator size="large" color="#f4d35e" />
            ) : (
              Pdf && (
                <Pdf
                  ref={pdfRef}
                  source={{ uri: pdfResolvedUri, cache: true }}
                  page={pdfCurrentPage}
                  scale={zoomScale}
                  minScale={1}
                  maxScale={3}
                  spacing={10}
                  fitPolicy={0}
                  enablePaging={false}
                  style={[
                    styles.pdfViewStyle,
                    {
                      width: baseViewerWidth,
                      height: baseViewerHeight,
                    },
                  ]}
                  onLoadComplete={(numberOfPages: number) => {
                    const total = Math.max(1, Number(numberOfPages) || 1);
                    setPdfTotalPages(total);
                    setPdfCurrentPage((curr) => Math.min(curr, total));
                  }}
                  onPageChanged={(page: number, numberOfPages: number) => {
                    setPdfCurrentPage(Math.max(1, Number(page) || 1));
                    if (numberOfPages) {
                      setPdfTotalPages(
                        Math.max(1, Number(numberOfPages) || 1)
                      );
                    }
                  }}
                  onError={() => {
                    Alert.alert(
                      'PDF Load Error',
                      'App ke andar PDF render nahi ho payi.'
                    );
                  }}
                />
              )
            )}
          </View>

          <View style={styles.fullModalFooter}>
            {previewTarget?.attachment && (
              <TouchableOpacity
                style={styles.downloadFooterBtn}
                onPress={() => {
                  void downloadFileToLocalStorage(previewTarget.attachment);
                }}
              >
                <Text style={styles.downloadFooterText}>Download</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={[styles.primaryBtn, { flex: 1, marginTop: 0 }]}
              onPress={closeAttachmentPreview}
            >
              <Text style={styles.primaryBtnText}>Done</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <NoorLedgerAppContent />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  offlinePage: {
    flex: 1,
    backgroundColor: '#0b3b2e',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    gap: 12,
  },
  offlineTitle: {
    color: '#fefae0',
    fontSize: 15,
    fontWeight: '600',
  },
  offlineCard: {
    width: '100%',
    backgroundColor: '#ffffff',
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#c9a227',
    padding: 20,
    gap: 12,
    elevation: 4,
  },
  offlineHeading: {
    fontSize: 19,
    fontWeight: '700',
    color: '#0b3b2e',
    textAlign: 'center',
  },
  offlineDesc: {
    fontSize: 13,
    color: '#475569',
    textAlign: 'center',
    lineHeight: 20,
  },
  retryBtn: {
    backgroundColor: '#14532d',
    borderWidth: 1,
    borderColor: '#c9a227',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  retryBtnText: {
    color: '#fefae0',
    fontWeight: '700',
    fontSize: 14,
  },
  page: {
    flex: 1,
    backgroundColor: '#eef3f0',
  },
  header: {
    backgroundColor: '#0b3b2e',
    borderBottomWidth: 2,
    borderBottomColor: '#c9a227',
    paddingHorizontal: 16,
    paddingBottom: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    elevation: 4,
  },
  brand: {
    color: '#fefae0',
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  subBrand: {
    color: '#b7e4c7',
    fontSize: 11,
    marginTop: 2,
  },
  navRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  roleBadge: {
    color: '#f4d35e',
    fontSize: 12,
    fontWeight: '700',
    maxWidth: 110,
  },
  logoutBtn: {
    backgroundColor: '#fefae0',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
  },
  logoutText: {
    color: '#0b3b2e',
    fontSize: 12,
    fontWeight: '700',
  },
  authContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 16,
  },
  loginIconWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  loginTopIcon: {
    width: 176,
    height: 176,
    borderRadius: 22,
    borderWidth: 4,
    borderColor: '#c9a227',
    backgroundColor: '#0b3b2e',
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#d8e2dc',
    marginBottom: 16,
    overflow: 'hidden',
    elevation: 2,
  },
  bismillahBox: {
    backgroundColor: '#0b3b2e',
    paddingVertical: 14,
    paddingHorizontal: 12,
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#c9a227',
  },
  bismillahText: {
    color: '#f4d35e',
    fontSize: 20,
    fontWeight: '700',
  },
  tabRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#d8e2dc',
    backgroundColor: '#f8faf9',
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  tabBtnActive: {
    backgroundColor: '#ffffff',
    borderBottomWidth: 3,
    borderBottomColor: '#14532d',
  },
  tabText: {
    color: '#52796f',
    fontWeight: '600',
    fontSize: 13,
  },
  tabTextActive: {
    color: '#0b3b2e',
    fontWeight: '700',
  },
  cardBody: {
    padding: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0b3b2e',
    marginBottom: 12,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1b4332',
    marginTop: 10,
    marginBottom: 5,
    letterSpacing: 0.2,
  },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#fcfdfb',
    color: '#0f172a',
    marginBottom: 8,
  },
  primaryBtn: {
    backgroundColor: '#14532d',
    borderWidth: 1,
    borderColor: '#c9a227',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
    marginTop: 10,
    elevation: 1,
  },
  primaryBtnText: {
    color: '#fefae0',
    fontWeight: '700',
    fontSize: 14,
  },
  updateActionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  downloadLaterBtn: {
    flex: 1,
    backgroundColor: '#e5e7eb',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  downloadLaterText: {
    color: '#0f172a',
    fontWeight: '700',
    fontSize: 13,
  },
  downloadNowBtn: {
    flex: 1.4,
    backgroundColor: '#16a34a',
    borderWidth: 1,
    borderColor: '#c9a227',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  downloadNowText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 13,
  },
  uploadBtnRow: {
    flexDirection: 'row',
    gap: 10,
    marginVertical: 8,
    alignItems: 'center',
  },
  uploadBtn: {
    flex: 1,
    backgroundColor: '#f4f7f5',
    borderWidth: 1,
    borderColor: '#14532d',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  uploadBtnText: {
    color: '#0b3b2e',
    fontWeight: '700',
    fontSize: 12,
  },
  pdfChipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: '#f8faf9',
    borderWidth: 1,
    borderColor: '#d8e2dc',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 6,
  },
  profilePhotoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#f8faf9',
    borderWidth: 1,
    borderColor: '#d8e2dc',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
  },
  profileAvatarPreview: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 2,
    borderColor: '#c9a227',
  },
  profileAvatarPlaceholder: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#e2e8f0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  userListAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: '#c9a227',
  },
  userListAvatarFallback: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#14532d',
    justifyContent: 'center',
    alignItems: 'center',
  },
  detailModalAvatar: {
    width: 90,
    height: 90,
    borderRadius: 45,
    borderWidth: 2,
    borderColor: '#c9a227',
  },
  detailModalAvatarFallback: {
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: '#14532d',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarPlaceholderText: {
    color: '#fefae0',
    fontWeight: '700',
    fontSize: 13,
  },
  attachedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#fef9e7',
    borderWidth: 1,
    borderColor: '#e9c46a',
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
    gap: 8,
  },
  attachedName: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0b3b2e',
  },
  fileTag: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#14532d',
  },
  hintText: {
    textAlign: 'center',
    color: '#52796f',
    fontSize: 12,
    marginTop: 10,
    padding: 8,
  },
  errorText: {
    color: '#dc2626',
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
    padding: 8,
    borderRadius: 8,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 8,
    fontSize: 12,
  },
  successText: {
    color: '#15803d',
    backgroundColor: '#dcfce7',
    borderWidth: 1,
    borderColor: '#bbf7d0',
    padding: 10,
    borderRadius: 8,
    fontWeight: '600',
    marginBottom: 8,
    fontSize: 12,
  },
  warnText: {
    color: '#8a6914',
    backgroundColor: '#fef9e7',
    borderWidth: 1,
    borderColor: '#fde68a',
    padding: 12,
    borderRadius: 10,
    fontSize: 12,
    lineHeight: 18,
  },
  scrollBody: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
  },
  summaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 16,
  },
  summaryBox: {
    flex: 1,
    minWidth: 102,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#d8e2dc',
    borderRadius: 12,
    padding: 12,
    elevation: 1,
  },
  summaryHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 4,
  },
  flowArrowBadge: {
    fontSize: 10,
    fontWeight: '700',
  },
  flowInText: {
    color: '#15803d',
  },
  flowOutText: {
    color: '#b91c1c',
  },
  balanceBox: {
    backgroundColor: '#0b3b2e',
    borderColor: '#c9a227',
  },
  summaryLabel: {
    fontSize: 11,
    color: '#52796f',
    fontWeight: '700',
  },
  summaryVal: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0b3b2e',
    marginTop: 4,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  typeChipWithDel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  typeMiniDelBtn: {
    backgroundColor: '#dc2626',
    borderRadius: 7,
    paddingHorizontal: 7,
    paddingVertical: 6,
  },
  typeMiniDelText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
  },
  choiceChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8faf9',
  },
  choiceChipActive: {
    backgroundColor: '#14532d',
    borderColor: '#14532d',
  },
  choiceChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1b4332',
  },
  choiceChipTextActive: {
    color: '#fefae0',
  },
  recordItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
    gap: 10,
  },
  recordTitle: {
    fontWeight: '700',
    color: '#0b3b2e',
    fontSize: 14,
  },
  recordSub: {
    color: '#52796f',
    fontSize: 12,
    marginTop: 3,
    lineHeight: 17,
  },
  recordAmount: {
    fontWeight: '700',
    color: '#0b3b2e',
    fontSize: 15,
  },
  smallBtn: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8faf9',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 7,
  },
  smallBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1b4332',
  },
  smallDangerBtn: {
    backgroundColor: '#dc2626',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 7,
  },
  smallDangerText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#ffffff',
  },
  benFilterBox: {
    marginTop: 16,
    marginBottom: 12,
    padding: 12,
    backgroundColor: '#f8faf9',
    borderWidth: 1,
    borderColor: '#d8e2dc',
    borderRadius: 12,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  clearSearchBtn: {
    backgroundColor: '#e2e8f0',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 9,
  },
  clearSearchText: {
    color: '#0b3b2e',
    fontWeight: '700',
    fontSize: 12,
  },
  benTableScroll: {
    borderWidth: 1,
    borderColor: '#d8e2dc',
    borderRadius: 10,
    backgroundColor: '#ffffff',
  },
  benHeaderRow: {
    flexDirection: 'row',
    backgroundColor: '#0b3b2e',
    paddingVertical: 10,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  benCellHeader: {
    color: '#f4d35e',
    fontWeight: '700',
    fontSize: 12,
  },
  benDataRow: {
    flexDirection: 'row',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
    alignItems: 'center',
  },
  benCell: {
    color: '#132a13',
    fontSize: 12,
    paddingRight: 6,
  },
  chatSubHint: {
    color: '#52796f',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 1,
  },
  groupBuilderBox: {
    backgroundColor: '#f8faf9',
    borderWidth: 1,
    borderColor: '#c9a227',
    borderRadius: 12,
    padding: 10,
    marginBottom: 10,
  },
  peerBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  peerChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8faf9',
  },
  peerChipActive: {
    backgroundColor: '#0b3b2e',
    borderColor: '#c9a227',
  },
  peerChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0b3b2e',
  },
  peerChipTextActive: {
    color: '#f4d35e',
  },
  contactCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    marginBottom: 8,
    backgroundColor: '#f8faf9',
    borderWidth: 1,
    borderColor: '#d8e2dc',
    borderRadius: 12,
    gap: 10,
  },
  unreadPill: {
    backgroundColor: '#0284c7',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  unreadPillText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
  },
  openChatText: {
    color: '#14532d',
    fontWeight: '700',
    fontSize: 12,
  },
  chatWindowPage: {
    flex: 1,
    backgroundColor: '#eef3f0',
  },
  chatWindowHeader: {
    backgroundColor: '#0b3b2e',
    borderBottomWidth: 2,
    borderBottomColor: '#c9a227',
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  chatWindowTitle: {
    color: '#fefae0',
    fontSize: 16,
    fontWeight: '700',
  },
  chatWindowBadge: {
    backgroundColor: '#f4d35e',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  chatWindowBadgeText: {
    color: '#0b3b2e',
    fontSize: 10,
    fontWeight: '700',
  },
  chatWindowStatus: {
    color: '#b7e4c7',
    fontSize: 11,
    marginTop: 2,
    fontWeight: '600',
  },
  chatWindowList: {
    padding: 12,
    gap: 8,
  },
  chatBubble: {
    maxWidth: '86%',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
  },
  chatBubbleMine: {
    alignSelf: 'flex-end',
    backgroundColor: '#eaf4ee',
    borderColor: '#14532d',
  },
  chatBubbleOther: {
    alignSelf: 'flex-start',
    backgroundColor: '#ffffff',
    borderColor: '#cbd5e1',
  },
  chatHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
    flexWrap: 'wrap',
  },
  chatSenderName: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0b3b2e',
  },
  chatRoleBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
  },
  chatAdminBadge: {
    backgroundColor: '#dcfce7',
  },
  chatTrustyBadge: {
    backgroundColor: '#fef3c7',
  },
  chatGroupBadge: {
    backgroundColor: '#ede9fe',
  },
  chatUserBadge: {
    backgroundColor: '#dbeafe',
  },
  chatRoleText: {
    fontSize: 10,
    fontWeight: '700',
  },
  chatAdminText: {
    color: '#166534',
  },
  chatTrustyText: {
    color: '#92400e',
  },
  chatGroupText: {
    color: '#5b21b6',
  },
  chatUserText: {
    color: '#1e40af',
  },
  chatImageThumb: {
    width: 210,
    height: 150,
    borderRadius: 10,
    marginBottom: 6,
    backgroundColor: '#e2e8f0',
  },
  audioBubbleBtn: {
    backgroundColor: '#0f766e',
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 6,
  },
  audioBubbleText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 12,
  },
  chatBodyText: {
    fontSize: 14,
    color: '#0f172a',
    lineHeight: 19,
  },
  chatMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    marginTop: 4,
  },
  chatTimeText: {
    fontSize: 10,
    color: '#64748b',
  },
  tickText: {
    fontSize: 12,
    fontWeight: '700',
    backgroundColor: 'transparent',
  },
  singleGreyTick: {
    color: '#64748b',
  },
  doubleBlueTick: {
    color: '#0284c7',
  },
  chatDraftPreviewBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#fef9e7',
    borderTopWidth: 1,
    borderTopColor: '#e9c46a',
  },
  chatWindowInputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
    padding: 10,
    backgroundColor: '#ffffff',
    borderTopWidth: 1,
    borderTopColor: '#d8e2dc',
  },
  mediaIconBtn: {
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  recordingBtnActive: {
    backgroundColor: '#dc2626',
    borderColor: '#dc2626',
  },
  mediaIconText: {
    fontSize: 15,
    color: '#0f172a',
    fontWeight: '700',
  },
  chatInputBox: {
    flex: 1,
    marginBottom: 0,
    minHeight: 42,
    maxHeight: 96,
    color: '#0f172a',
    fontSize: 14,
  },
  chatSendBtn: {
    backgroundColor: '#14532d',
    borderWidth: 1,
    borderColor: '#c9a227',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    justifyContent: 'center',
    alignItems: 'center',
  },
  myStatsBox: {
    backgroundColor: '#f8faf9',
    borderWidth: 1,
    borderColor: '#c9a227',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  myStatsHeading: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0b3b2e',
    marginBottom: 8,
  },
  myStatsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  myStatItem: {
    flex: 1,
    minWidth: 74,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#d8e2dc',
    borderRadius: 10,
    padding: 9,
  },
  myStatLabel: {
    fontSize: 11,
    color: '#52796f',
    fontWeight: '600',
  },
  myStatValue: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0b3b2e',
    marginTop: 2,
  },
  changePassCard: {
    backgroundColor: '#f8faf9',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 12,
    padding: 12,
    marginTop: 14,
  },
  backupCard: {
    backgroundColor: '#f8faf9',
    borderWidth: 1,
    borderColor: '#c9a227',
    borderRadius: 12,
    padding: 12,
    marginTop: 14,
  },
  drawer: {
    position: 'absolute',
    left: 10,
    right: 10,
    backgroundColor: '#ffffff',
    borderWidth: 2,
    borderColor: '#c9a227',
    borderRadius: 14,
    padding: 14,
    zIndex: 20,
    elevation: 6,
  },
  fullScreenDrawer: {
    left: 8,
    right: 8,
    borderRadius: 14,
    display: 'flex',
    flexDirection: 'column',
  },
  fullDrawerScroll: {
    flex: 1,
  },
  drawerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 8,
    marginBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  drawerTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0b3b2e',
  },
  closeText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0b3b2e',
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  infoLine: {
    fontSize: 13,
    color: '#132a13',
    marginBottom: 7,
    lineHeight: 18,
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#0b3b2e',
    borderTopWidth: 2,
    borderTopColor: '#c9a227',
    justifyContent: 'center',
    zIndex: 30,
    elevation: 8,
  },
  bottomScrollRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingTop: 6,
    gap: 8,
  },
  bottomCompactBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#c9a227',
    justifyContent: 'center',
    alignItems: 'center',
  },
  bottomCategoryBtn: {
    backgroundColor: '#14532d',
  },
  bottomDocBtn: {
    backgroundColor: '#1b6b50',
    borderColor: '#f4d35e',
  },
  bottomBenBtn: {
    backgroundColor: '#fef9e7',
  },
  bottomChatBtn: {
    backgroundColor: '#0f766e',
    borderColor: '#f4d35e',
  },
  bottomAccountBtn: {
    backgroundColor: '#fefae0',
  },
  bottomCompactBtnText: {
    color: '#fefae0',
    fontWeight: '700',
    fontSize: 12,
  },
  bottomCompactDarkText: {
    color: '#0b3b2e',
    fontWeight: '700',
    fontSize: 12,
  },
  bottomActiveBtn: {
    backgroundColor: '#f4d35e',
  },
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 18,
  },
  modalCard: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#c9a227',
    padding: 18,
    elevation: 6,
  },
  bismillahSmall: {
    textAlign: 'center',
    color: '#14532d',
    fontWeight: '700',
    marginBottom: 4,
  },
  modalTitle: {
    textAlign: 'center',
    fontSize: 17,
    fontWeight: '700',
    color: '#0b3b2e',
    marginBottom: 12,
  },
  receiptAmount: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0b3b2e',
    marginTop: 10,
  },
  receiptActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 14,
  },
  receiptDeleteBtn: {
    backgroundColor: '#dc2626',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullModalPage: {
    flex: 1,
    backgroundColor: '#0b3b2e',
  },
  fullModalHeader: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#c9a227',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  fullModalTitle: {
    color: '#fefae0',
    fontSize: 16,
    fontWeight: '700',
  },
  fullModalSub: {
    color: '#b7e4c7',
    fontSize: 12,
    marginTop: 2,
  },
  fullCloseBtn: {
    backgroundColor: '#fefae0',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
  },
  fullCloseText: {
    color: '#0b3b2e',
    fontWeight: '700',
    fontSize: 12,
  },
  zoomBar: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: '#14532d',
  },
  zoomBtn: {
    backgroundColor: '#fefae0',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  zoomBtnText: {
    color: '#0b3b2e',
    fontWeight: '700',
    fontSize: 12,
  },
  zoomResetBtn: {
    backgroundColor: '#f4d35e',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  zoomResetText: {
    color: '#0b3b2e',
    fontWeight: '700',
    fontSize: 12,
  },
  pageNavBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: '#0f4c3a',
    borderTopWidth: 1,
    borderTopColor: 'rgba(201, 162, 39, 0.4)',
    gap: 8,
  },
  pageNavBtn: {
    backgroundColor: '#fefae0',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  pageNavBtnText: {
    color: '#0b3b2e',
    fontWeight: '700',
    fontSize: 12,
  },
  pageCounterText: {
    color: '#f4d35e',
    fontWeight: '700',
    fontSize: 13,
  },
  pdfCanvasContainer: {
    flex: 1,
    backgroundColor: '#111827',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 12,
  },
  pdfViewStyle: {
    backgroundColor: '#ffffff',
    borderRadius: 8,
  },
  zoomViewport: {
    flex: 1,
    backgroundColor: '#111827',
  },
  zoomContentContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  fullModalFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    backgroundColor: '#0b3b2e',
    borderTopWidth: 1,
    borderTopColor: '#c9a227',
  },
  downloadFooterBtn: {
    backgroundColor: '#fefae0',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  downloadFooterText: {
    color: '#0b3b2e',
    fontWeight: '700',
    fontSize: 12,
  },
  fullDeleteBtn: {
    backgroundColor: '#dc2626',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
});