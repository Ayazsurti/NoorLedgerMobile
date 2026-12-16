import React, { useState, useEffect, useCallback } from 'react';
import { StatusBar } from 'expo-status-bar';
import * as Network from 'expo-network';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  SafeAreaView,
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
} from 'react-native';

interface UserPermissions {
  canAddEntry: boolean;
  canCreateCategory: boolean;
  canDeleteEntry: boolean;
}

interface AttachedFile {
  kind: 'image' | 'pdf';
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

interface CategoryItem {
  id: number;
  name: string;
  defaultType: EntryType;
}

interface ContributionEntry {
  id: number;
  receiptNo: string;
  entryType: EntryType;
  category: string;
  contributor: string;
  amount: number;
  date: string;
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
  | 'account';
type AccountSubTab =
  | 'overview'
  | 'createUser'
  | 'userList'
  | 'createTrusty'
  | 'trustyList';

interface PreviewTarget {
  title: string;
  subtitle?: string;
  attachment: AttachedFile;
  onDelete?: () => void;
}

const STORAGE_KEYS = {
  users: '@noorledger_users_v4',
  trusties: '@noorledger_trusties_v4',
  categories: '@noorledger_categories_v4',
  entries: '@noorledger_entries_v4',
  documents: '@noorledger_documents_v4',
  beneficiaries: '@noorledger_beneficiaries_v4',
};

const ADMIN_CREDS = {
  username: 'admin',
  password: 'admin123',
};

const ENTRY_TYPES: EntryType[] = ['Zakat', 'Chanda', 'Donation', 'Expense'];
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

async function ensureLocalPdfUri(uri: string, fileName: string): Promise<string> {
  if (!uri) return uri;
  if (uri.startsWith('file://')) {
    return uri;
  }

  try {
    const baseName =
      fileName.replace(/[^a-zA-Z0-9._-]/g, '_') || 'document.pdf';
    const finalName = baseName.toLowerCase().endsWith('.pdf')
      ? baseName
      : `${baseName}.pdf`;
    const cacheDir = FileSystem.cacheDirectory;
    if (!cacheDir) {
      return uri;
    }
    const targetUri = `${cacheDir}${Date.now()}_${finalName}`;
    await FileSystem.copyAsync({ from: uri, to: targetUri });
    return targetUri;
  } catch {
    return uri;
  }
}

async function openPdfWithChooser(uri: string, fileName: string): Promise<void> {
  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    Alert.alert(
      'Open With Unavailable',
      'Is device par Open With / share menu available nahi hai.'
    );
    return;
  }

  const preparedUri = await ensureLocalPdfUri(uri, fileName);

  try {
    await Sharing.shareAsync(preparedUri, {
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
      dialogTitle: 'Open With',
    });
    return;
  } catch {
    // Agar cached URI par issue aaye toh direct picked URI try karein
  }

  if (preparedUri !== uri) {
    try {
      await Sharing.shareAsync(uri, {
        mimeType: 'application/pdf',
        UTI: 'com.adobe.pdf',
        dialogTitle: 'Open With',
      });
      return;
    } catch {
      // final fallback alert below
    }
  }

  Alert.alert(
    'Open With Failed',
    'PDF ka Open With menu open nahi ho paya. Kripya dubara try karein ya phone mein PDF/Drive app check karein.'
  );
}

export default function App() {
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();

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

  const [storageReady, setStorageReady] = useState<boolean>(false);
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [trusties, setTrusties] = useState<TrustyAccount[]>([]);
  const [categories, setCategories] =
    useState<CategoryItem[]>(DEFAULT_CATEGORIES);
  const [entries, setEntries] = useState<ContributionEntry[]>([]);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [beneficiaries, setBeneficiaries] = useState<BeneficiaryRecord[]>([]);

  useEffect(() => {
    let active = true;
    const loadPersistedData = async () => {
      try {
        const [
          savedUsers,
          savedTrusties,
          savedCategories,
          savedEntries,
          savedDocuments,
          savedBeneficiaries,
        ] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEYS.users),
          AsyncStorage.getItem(STORAGE_KEYS.trusties),
          AsyncStorage.getItem(STORAGE_KEYS.categories),
          AsyncStorage.getItem(STORAGE_KEYS.entries),
          AsyncStorage.getItem(STORAGE_KEYS.documents),
          AsyncStorage.getItem(STORAGE_KEYS.beneficiaries),
        ]);

        if (!active) return;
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

  const currentUser =
    role === 'user'
      ? users.find((u) => u.id === currentUserId) || null
      : null;
  const currentTrusty =
    role === 'trusty'
      ? trusties.find((t) => t.id === currentTrustyId) || null
      : null;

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

  // Create user details + multiple PDFs states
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
  const [userPdfDocs, setUserPdfDocs] = useState<AttachedFile[]>([]);
  const [status, setStatus] = useState<'active' | 'inactive'>('active');
  const [permAddEntry, setPermAddEntry] = useState(true);
  const [permCreateCategory, setPermCreateCategory] = useState(false);
  const [permDeleteEntry, setPermDeleteEntry] = useState(false);
  const [createUserMsg, setCreateUserMsg] = useState('');

  // Create Trusty details + multiple PDFs states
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
  const [trustyPdfDocs, setTrustyPdfDocs] = useState<AttachedFile[]>([]);
  const [tStatus, setTStatus] = useState<'active' | 'inactive'>('active');
  const [tPermAddEntry, setTPermAddEntry] = useState(true);
  const [tPermCreateCategory, setTPermCreateCategory] = useState(true);
  const [tPermDeleteEntry, setTPermDeleteEntry] = useState(false);
  const [createTrustyMsg, setCreateTrustyMsg] = useState('');

  // Create category states
  const [categoryName, setCategoryName] = useState('');
  const [categoryDefaultType, setCategoryDefaultType] =
    useState<EntryType>('Chanda');
  const [categoryMsg, setCategoryMsg] = useState('');

  // Add document states
  const [docTitle, setDocTitle] = useState('');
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

  // Beneficiary states + filter states
  const [benName, setBenName] = useState('');
  const [benMobile, setBenMobile] = useState('');
  const [benAddress, setBenAddress] = useState('');
  const [benHelpType, setBenHelpType] = useState<string>(HELP_TYPES[0]);
  const [benMsg, setBenMsg] = useState('');
  const [benFilterField, setBenFilterField] =
    useState<BeneficiaryFilterField>('all');
  const [benSearchQuery, setBenSearchQuery] = useState('');

  // Entry states
  const [entryType, setEntryType] = useState<EntryType>('Zakat');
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
  const [filterType, setFilterType] = useState<'All' | EntryType>('All');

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

  const handleViewAttachment = async (target: PreviewTarget) => {
    if (target.attachment.kind === 'pdf') {
      await openPdfWithChooser(target.attachment.uri, target.attachment.name);
      return;
    }

    setZoomScale(1);
    setPreviewTarget(target);
  };

  const closeAttachmentPreview = () => {
    setZoomScale(1);
    setPreviewTarget(null);
  };

  const handleZoomIn = () => {
    setZoomScale((prev) => Math.min(3, Number((prev + 0.5).toFixed(1))));
  };

  const handleZoomOut = () => {
    setZoomScale((prev) => Math.max(1, Number((prev - 0.5).toFixed(1))));
  };

  const handleZoomReset = () => {
    setZoomScale(1);
  };

  const handleLogin = () => {
    setLoginError('');
    if (loginTab === 'admin') {
      if (
        loginUsername.trim() === ADMIN_CREDS.username &&
        loginPassword.trim() === ADMIN_CREDS.password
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

  const addPdfToList = async (onAdd: (file: AttachedFile) => void) => {
    const result = await DocumentPicker.getDocumentAsync({
      type: 'application/pdf',
      multiple: true,
      copyToCacheDirectory: true,
    });

    if (!result.canceled && result.assets.length > 0) {
      for (const file of result.assets) {
        const localUri = await ensureLocalPdfUri(file.uri, file.name);
        onAdd({
          kind: 'pdf',
          name: file.name,
          uri: localUri,
          mimeType: file.mimeType || 'application/pdf',
          size: file.size,
        });
      }
    }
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

    const newCat: CategoryItem = {
      id: Date.now(),
      name: trimmed,
      defaultType: categoryDefaultType,
    };
    setCategories((prev) => [...prev, newCat]);
    setCustomCategory(trimmed);
    setDocCategory(trimmed);
    setEntryType(categoryDefaultType);
    setCategoryName('');
    setCategoryMsg(`Category "${trimmed}" add ho gayi.`);
  };

  const deleteCategory = (id: number) => {
    if (!canCreateCategory) return;
    if (categories.length <= 1) {
      Alert.alert('Required', 'Kam se kam ek category honi chahiye.');
      return;
    }
    setCategories((prev) => prev.filter((c) => c.id !== id));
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
      'Delete Beneficiary?',
      `Kya aap "${ben.name}" ko list se delete karna chahte hain?`,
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
      setAttachedFile({
        kind: 'image',
        name: asset.fileName || `camera_${Date.now()}.jpg`,
        uri: asset.uri,
        mimeType: asset.mimeType || 'image/jpeg',
        size: asset.fileSize,
      });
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
      setAttachedFile({
        kind: 'image',
        name: asset.fileName || `gallery_${Date.now()}.jpg`,
        uri: asset.uri,
        mimeType: asset.mimeType || 'image/jpeg',
        size: asset.fileSize,
      });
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
    await addPdfToList(setAttachedFile);
  };

  const handleAddDocument = () => {
    setDocMsg('');
    if (!docTitle.trim() && !attachedFile) {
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
      docTitle.trim() || attachedFile?.name || 'Attached Document';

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
      attachment: attachedFile,
    };

    setDocuments((prev) => [newDoc, ...prev]);
    setDocTitle('');
    setDocRef('');
    setLinkedName('');
    setDocNotes('');
    setAttachedFile(undefined);
    setDocMsg(`Document "${newDoc.docTitle}" (${timeStr}) save ho gaya.`);
  };

  const deleteDocument = (id: number) => {
    setDocuments((prev) => prev.filter((d) => d.id !== id));
    setPreviewTarget((prev) => (prev ? null : prev));
    setZoomScale(1);
  };

  const confirmDeleteDocument = (doc: DocumentRecord) => {
    Alert.alert(
      'Delete Document?',
      `Kya aap "${doc.docTitle}" ko delete karna chahte hain?`,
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
    const receiptCode = `NR-${String(entries.length + 1).padStart(
      4,
      '0'
    )}-${Math.floor(100 + Math.random() * 900)}`;

    const newEntry: ContributionEntry = {
      id: Date.now(),
      receiptNo: receiptCode,
      entryType,
      category: selectedCategory,
      contributor: contributor.trim() || 'Anonymous',
      amount: numericAmount,
      date: entryDate,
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

  const handleLogout = () => {
    setRole(null);
    setCurrentUserId(null);
    setCurrentTrustyId(null);
    setBottomDrawer(null);
    setSelectedReceipt(null);
    setSelectedPersonDetail(null);
    closeAttachmentPreview();
    setLoginUsername('');
    setLoginPassword('');
    setLoginError('');
    setCreateUserMsg('');
    setCreateTrustyMsg('');
    setCategoryMsg('');
    setDocMsg('');
    setBenMsg('');
    setBenSearchQuery('');
    setBenFilterField('all');
    setAttachedFile(undefined);
    setProfilePhotoUri(undefined);
    setUserPdfDocs([]);
    setTProfilePhotoUri(undefined);
    setTrustyPdfDocs([]);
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
      <SafeAreaView style={styles.offlinePage}>
        <StatusBar style="light" />
        <ActivityIndicator size="large" color="#f4d35e" />
        <Text style={styles.offlineTitle}>
          {!storageReady
            ? 'Loading Saved Data...'
            : 'Internet Connection Check...'}
        </Text>
      </SafeAreaView>
    );
  }

  if (!hasInternet) {
    return (
      <SafeAreaView style={styles.offlinePage}>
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
      </SafeAreaView>
    );
  }

  const totalZakat = entries
    .filter((e) => e.entryType === 'Zakat')
    .reduce((s, e) => s + e.amount, 0);
  const totalChanda = entries
    .filter((e) => e.entryType === 'Chanda')
    .reduce((s, e) => s + e.amount, 0);
  const totalDonation = entries
    .filter((e) => e.entryType === 'Donation')
    .reduce((s, e) => s + e.amount, 0);
  const totalExpense = entries
    .filter((e) => e.entryType === 'Expense')
    .reduce((s, e) => s + e.amount, 0);
  const availableBalance =
    totalZakat + totalChanda + totalDonation - totalExpense;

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

  const baseViewerWidth = Math.max(260, screenWidth - 32);
  const baseViewerHeight = Math.max(260, screenHeight - 250);

  return (
    <SafeAreaView style={styles.page}>
      <StatusBar style="light" />

      {/* Top Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.brand}>☪ NoorLedger</Text>
          <Text style={styles.subBrand}>
            Zakat • Chanda • Docs ({documents.length}) • Ben ({beneficiaries.length})
          </Text>
        </View>
        {role && (
          <View style={styles.navRight}>
            <Text style={styles.roleBadge}>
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
        <ScrollView contentContainerStyle={styles.authContainer}>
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
                placeholder={
                  loginTab === 'admin'
                    ? 'admin'
                    : loginTab === 'trusty'
                    ? 'Admin se mila Trusty username'
                    : 'Admin se mila User username'
                }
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
                placeholder={
                  loginTab === 'admin'
                    ? 'admin123'
                    : loginTab === 'trusty'
                    ? 'Admin se mila Trusty password'
                    : 'Admin se mila User password'
                }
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

              <Text style={styles.hintText}>
                {loginTab === 'admin'
                  ? ''
                  : loginTab === 'trusty'
                  ? ''
                  : ''}
              </Text>
            </View>
          </View>
        </ScrollView>
      ) : (
        <ScrollView
          style={styles.scrollBody}
          contentContainerStyle={styles.scrollContent}
        >
          {/* Summary */}
          <View style={styles.summaryRow}>
            <View style={styles.summaryBox}>
              <Text style={styles.summaryLabel}>Zakat</Text>
              <Text style={styles.summaryVal}>₹{totalZakat}</Text>
            </View>
            <View style={styles.summaryBox}>
              <Text style={styles.summaryLabel}>Chanda</Text>
              <Text style={styles.summaryVal}>₹{totalChanda}</Text>
            </View>
            <View style={styles.summaryBox}>
              <Text style={styles.summaryLabel}>Donation</Text>
              <Text style={styles.summaryVal}>₹{totalDonation}</Text>
            </View>
            <View style={styles.summaryBox}>
              <Text style={styles.summaryLabel}>Kharch</Text>
              <Text style={[styles.summaryVal, { color: '#b91c1c' }]}>
                ₹{totalExpense}
              </Text>
            </View>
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
                    {ENTRY_TYPES.map((t) => (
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
                          {t}
                        </Text>
                      </TouchableOpacity>
                    ))}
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
                    {entryType === 'Expense'
                      ? 'Recipient / Purpose'
                      : 'Donor Name'}
                  </Text>
                  <TextInput
                    style={styles.input}
                    value={contributor}
                    onChangeText={setContributor}
                    placeholder={
                      entryType === 'Expense'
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
                      + Save {entryType}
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
                {(['All', ...ENTRY_TYPES] as const).map((f) => (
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
                filteredEntries.map((item) => (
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
                          item.entryType === 'Expense' && { color: '#b91c1c' },
                        ]}
                      >
                        {item.entryType === 'Expense' ? '-' : '+'}₹{item.amount}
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
                            onPress={() => deleteEntry(item.id)}
                          >
                            <Text style={styles.smallDangerText}>Del</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>
                  </View>
                ))
              )}
            </View>
          </View>
        </ScrollView>
      )}

      {/* Drawer 1: Create Category */}
      {role && bottomDrawer === 'category' && canCreateCategory && (
        <View style={[styles.drawer, styles.fullScreenDrawer]}>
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
              {ENTRY_TYPES.map((t) => (
                <TouchableOpacity
                  key={t}
                  style={[
                    styles.choiceChip,
                    categoryDefaultType === t && styles.choiceChipActive,
                  ]}
                  onPress={() => setCategoryDefaultType(t)}
                >
                  <Text
                    style={[
                      styles.choiceChipText,
                      categoryDefaultType === t && styles.choiceChipTextActive,
                    ]}
                  >
                    {t}
                  </Text>
                </TouchableOpacity>
              ))}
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
                    Default Type: {c.defaultType}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.smallDangerBtn}
                  onPress={() => deleteCategory(c.id)}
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
        <View style={[styles.drawer, styles.fullScreenDrawer]}>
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

            <Text style={styles.label}>Attachment</Text>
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
                    {attachedFile.name}
                  </Text>
                  {typeof attachedFile.size === 'number' && (
                    <Text style={styles.recordSub}>
                      {(attachedFile.size / 1024).toFixed(1)} KB
                    </Text>
                  )}
                </View>
                <TouchableOpacity
                  onPress={() => setAttachedFile(undefined)}
                  style={styles.smallDangerBtn}
                >
                  <Text style={styles.smallDangerText}>Remove</Text>
                </TouchableOpacity>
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

            {documents.length === 0 ? (
              <Text style={styles.hintText}>Abhi koi document save nahi hai.</Text>
            ) : (
              documents.map((doc) => (
                <View key={doc.id} style={styles.recordItem}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.recordTitle}>
                      {doc.docTitle} ({doc.docRef})
                    </Text>
                    <Text style={styles.recordSub}>
                      {doc.category} | {doc.linkedName} | {doc.date} •{' '}
                      {doc.uploadTime}
                    </Text>
                    {doc.attachment && (
                      <Text style={styles.fileTag}>
                        {doc.attachment.kind === 'image'
                          ? '📷 Image'
                          : '📄 PDF'}
                        : {doc.attachment.name}
                      </Text>
                    )}
                    {doc.notes ? (
                      <Text style={styles.recordSub}>{doc.notes}</Text>
                    ) : null}
                  </View>
                  <View style={{ gap: 6 }}>
                    {doc.attachment && (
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
          </ScrollView>
        </View>
      )}

      {/* Drawer 3: Beneficiary List */}
      {role && bottomDrawer === 'beneficiary' && (
        <View style={[styles.drawer, styles.fullScreenDrawer]}>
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

            {/* Filter & Search Section */}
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

      {/* Drawer 4: Account, Users Details & Trusty Details Panel */}
      {role && bottomDrawer === 'account' && (
        <View style={[styles.drawer, styles.fullScreenDrawer]}>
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
            {accountTab === 'overview' && (
              <View style={{ marginTop: 8 }}>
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
                    ? ADMIN_CREDS.username
                    : activeProfile?.username || '-'}
                </Text>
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
                      PDF Documents ({activeProfile.userDocuments.length}):
                    </Text>
                    {activeProfile.userDocuments.length === 0 ? (
                      <Text style={styles.recordSub}>Koi PDF attached nahi.</Text>
                    ) : (
                      activeProfile.userDocuments.map((pdfItem, idx) => (
                        <View
                          key={`${pdfItem.uri}-${idx}`}
                          style={styles.pdfChipRow}
                        >
                          <Text style={styles.fileTag} numberOfLines={1}>
                            📄 {pdfItem.name}
                          </Text>
                          <TouchableOpacity
                            style={styles.smallBtn}
                            onPress={() =>
                              void handleViewAttachment({
                                title: pdfItem.name,
                                subtitle: `${activeProfile.fullName} — PDF`,
                                attachment: pdfItem,
                              })
                            }
                          >
                            <Text style={styles.smallBtnText}>View</Text>
                          </TouchableOpacity>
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
              </View>
            )}

            {/* Admin: Create User Account, Multiple PDFs & Details */}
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
                        onPress={() => setProfilePhotoUri(undefined)}
                      >
                        <Text style={styles.smallDangerText}>Remove Photo</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>

                <Text style={styles.label}>
                  User Documents (PDF — Multiple Allowed)
                </Text>
                <TouchableOpacity
                  style={styles.uploadBtn}
                  onPress={() =>
                    void addPdfToList((file) =>
                      setUserPdfDocs((prev) => [...prev, file])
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
                      📄 {pdfItem.name}
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      <TouchableOpacity
                        style={styles.smallBtn}
                        onPress={() =>
                          void handleViewAttachment({
                            title: pdfItem.name,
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
                          setUserPdfDocs((prev) =>
                            prev.filter((_, i) => i !== idx)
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
                          Pass: {u.password} | {u.status.toUpperCase()} | PDFs:{' '}
                          {u.userDocuments.length}
                        </Text>
                        {u.userDocuments.map((pdfItem, idx) => (
                          <View
                            key={`${pdfItem.uri}-${idx}`}
                            style={styles.pdfChipRow}
                          >
                            <Text style={styles.fileTag} numberOfLines={1}>
                              📄 {pdfItem.name}
                            </Text>
                            <TouchableOpacity
                              style={styles.smallBtn}
                              onPress={() =>
                                void handleViewAttachment({
                                  title: pdfItem.name,
                                  subtitle: `User: ${u.fullName} (@${u.username})`,
                                  attachment: pdfItem,
                                  onDelete: () =>
                                    removePersonPdfAtIndex('User', u.id, idx),
                                })
                              }
                            >
                              <Text style={styles.smallBtnText}>View</Text>
                            </TouchableOpacity>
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
                          onPress={() => deleteUser(u.id)}
                        >
                          <Text style={styles.smallDangerText}>Delete</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))
                )}
              </View>
            )}

            {/* Admin Only: Create Trusty Account, Multiple PDFs, Permissions & Details */}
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
                        onPress={() => setTProfilePhotoUri(undefined)}
                      >
                        <Text style={styles.smallDangerText}>Remove Photo</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>

                <Text style={styles.label}>
                  Trusty Documents (PDF — Multiple Allowed)
                </Text>
                <TouchableOpacity
                  style={styles.uploadBtn}
                  onPress={() =>
                    void addPdfToList((file) =>
                      setTrustyPdfDocs((prev) => [...prev, file])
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
                      📄 {pdfItem.name}
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      <TouchableOpacity
                        style={styles.smallBtn}
                        onPress={() =>
                          void handleViewAttachment({
                            title: pdfItem.name,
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
                          setTrustyPdfDocs((prev) =>
                            prev.filter((_, i) => i !== idx)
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
                          Pass: {t.password} | {t.status.toUpperCase()} | PDFs:{' '}
                          {t.userDocuments.length}
                        </Text>
                        {t.userDocuments.map((pdfItem, idx) => (
                          <View
                            key={`${pdfItem.uri}-${idx}`}
                            style={styles.pdfChipRow}
                          >
                            <Text style={styles.fileTag} numberOfLines={1}>
                              📄 {pdfItem.name}
                            </Text>
                            <TouchableOpacity
                              style={styles.smallBtn}
                              onPress={() =>
                                void handleViewAttachment({
                                  title: pdfItem.name,
                                  subtitle: `Trusty: ${t.fullName} (@${t.username})`,
                                  attachment: pdfItem,
                                  onDelete: () =>
                                    removePersonPdfAtIndex('Trusty', t.id, idx),
                                })
                              }
                            >
                              <Text style={styles.smallBtnText}>View</Text>
                            </TouchableOpacity>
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
                          onPress={() => deleteTrusty(t.id)}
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
        <View style={styles.bottomBar}>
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
                  PDF Documents ({selectedPersonDetail.profile.userDocuments.length}):
                </Text>
                {selectedPersonDetail.profile.userDocuments.length === 0 ? (
                  <Text style={styles.recordSub}>Koi PDF attached nahi.</Text>
                ) : (
                  selectedPersonDetail.profile.userDocuments.map(
                    (pdfItem, idx) => (
                      <View
                        key={`${pdfItem.uri}-${idx}`}
                        style={styles.pdfChipRow}
                      >
                        <Text style={styles.fileTag} numberOfLines={1}>
                          📄 {pdfItem.name}
                        </Text>
                        <TouchableOpacity
                          style={styles.smallBtn}
                          onPress={() =>
                            void handleViewAttachment({
                              title: pdfItem.name,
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
            <Text style={styles.modalTitle}>NoorLedger Slip</Text>
            {selectedReceipt && (
              <>
                <Text style={styles.infoLine}>
                  Receipt: {selectedReceipt.receiptNo}
                </Text>
                <Text style={styles.infoLine}>
                  Date: {selectedReceipt.date}
                </Text>
                <Text style={styles.infoLine}>
                  Type: {selectedReceipt.entryType}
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
              </>
            )}
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => setSelectedReceipt(null)}
            >
              <Text style={styles.primaryBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Full-Size Photo Preview Modal */}
      <Modal
        visible={Boolean(previewTarget && previewTarget.attachment.kind === 'image')}
        transparent={false}
        animationType="slide"
        onRequestClose={closeAttachmentPreview}
      >
        <SafeAreaView style={styles.fullModalPage}>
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
            <TouchableOpacity style={styles.zoomResetBtn} onPress={handleZoomReset}>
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
            maximumZoomScale={3}
            minimumZoomScale={1}
          >
            <ScrollView
              horizontal
              contentContainerStyle={{ alignItems: 'center' }}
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
            {previewTarget?.onDelete && (
              <TouchableOpacity
                style={styles.fullDeleteBtn}
                onPress={() => {
                  const action = previewTarget.onDelete;
                  if (!action) return;
                  Alert.alert(
                    'Delete Photo?',
                    `Kya aap "${previewTarget.attachment.name}" ko delete karna chahte hain?`,
                    [
                      { text: 'No', style: 'cancel' },
                      {
                        text: 'Yes',
                        style: 'destructive',
                        onPress: () => action(),
                      },
                    ]
                  );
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
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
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
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#c9a227',
    padding: 18,
    gap: 10,
  },
  offlineHeading: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0b3b2e',
    textAlign: 'center',
  },
  offlineDesc: {
    fontSize: 13,
    color: '#52796f',
    textAlign: 'center',
    lineHeight: 19,
  },
  retryBtn: {
    backgroundColor: '#14532d',
    borderWidth: 1,
    borderColor: '#c9a227',
    borderRadius: 8,
    paddingVertical: 11,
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
    backgroundColor: '#f4f7f5',
  },
  header: {
    backgroundColor: '#0b3b2e',
    borderBottomWidth: 2,
    borderBottomColor: '#c9a227',
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brand: {
    color: '#fefae0',
    fontSize: 17,
    fontWeight: '700',
  },
  subBrand: {
    color: '#b7e4c7',
    fontSize: 11,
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
  },
  logoutBtn: {
    backgroundColor: '#fefae0',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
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
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#d8e2dc',
    marginBottom: 14,
    overflow: 'hidden',
  },
  bismillahBox: {
    backgroundColor: '#0b3b2e',
    padding: 10,
    alignItems: 'center',
  },
  bismillahText: {
    color: '#f4d35e',
    fontSize: 16,
    fontWeight: '700',
  },
  tabRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#d8e2dc',
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 4,
    alignItems: 'center',
    backgroundColor: '#f8faf9',
  },
  tabBtnActive: {
    backgroundColor: '#ffffff',
    borderBottomWidth: 3,
    borderBottomColor: '#14532d',
  },
  tabText: {
    color: '#52796f',
    fontWeight: '600',
    fontSize: 12,
  },
  tabTextActive: {
    color: '#0b3b2e',
    fontWeight: '700',
  },
  cardBody: {
    padding: 14,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0b3b2e',
    marginBottom: 10,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1b4332',
    marginTop: 8,
    marginBottom: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: '#ffffff',
    marginBottom: 6,
  },
  primaryBtn: {
    backgroundColor: '#14532d',
    borderWidth: 1,
    borderColor: '#c9a227',
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryBtnText: {
    color: '#fefae0',
    fontWeight: '700',
  },
  uploadBtnRow: {
    flexDirection: 'row',
    gap: 8,
    marginVertical: 6,
    alignItems: 'center',
  },
  uploadBtn: {
    flex: 1,
    backgroundColor: '#f4f7f5',
    borderWidth: 1,
    borderColor: '#14532d',
    borderRadius: 8,
    paddingVertical: 9,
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
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    marginTop: 4,
  },
  profilePhotoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#f8faf9',
    borderWidth: 1,
    borderColor: '#d8e2dc',
    borderRadius: 10,
    padding: 10,
    marginBottom: 6,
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
    borderRadius: 8,
    padding: 8,
    marginBottom: 6,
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
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 8,
  },
  successText: {
    color: '#15803d',
    backgroundColor: '#dcfce7',
    padding: 8,
    borderRadius: 6,
    fontWeight: '600',
    marginBottom: 8,
  },
  warnText: {
    color: '#8a6914',
    backgroundColor: '#fef9e7',
    padding: 10,
    borderRadius: 8,
    fontSize: 12,
  },
  scrollBody: {
    flex: 1,
  },
  scrollContent: {
    padding: 14,
    paddingBottom: 84,
  },
  summaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  summaryBox: {
    flex: 1,
    minWidth: 100,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#d8e2dc',
    borderRadius: 10,
    padding: 10,
  },
  balanceBox: {
    backgroundColor: '#0b3b2e',
    borderColor: '#c9a227',
  },
  summaryLabel: {
    fontSize: 11,
    color: '#52796f',
    fontWeight: '600',
  },
  summaryVal: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0b3b2e',
    marginTop: 2,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 6,
  },
  choiceChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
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
    paddingVertical: 10,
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
    marginTop: 2,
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
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  smallBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1b4332',
  },
  smallDangerBtn: {
    backgroundColor: '#dc2626',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  smallDangerText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#ffffff',
  },
  benFilterBox: {
    marginTop: 16,
    marginBottom: 10,
    padding: 10,
    backgroundColor: '#f8faf9',
    borderWidth: 1,
    borderColor: '#d8e2dc',
    borderRadius: 10,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  clearSearchBtn: {
    backgroundColor: '#e2e8f0',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
  },
  clearSearchText: {
    color: '#0b3b2e',
    fontWeight: '700',
    fontSize: 12,
  },
  benTableScroll: {
    borderWidth: 1,
    borderColor: '#d8e2dc',
    borderRadius: 8,
    backgroundColor: '#ffffff',
  },
  benHeaderRow: {
    flexDirection: 'row',
    backgroundColor: '#0b3b2e',
    paddingVertical: 8,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  benCellHeader: {
    color: '#f4d35e',
    fontWeight: '700',
    fontSize: 12,
  },
  benDataRow: {
    flexDirection: 'row',
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
    alignItems: 'center',
  },
  benCell: {
    color: '#132a13',
    fontSize: 12,
    paddingRight: 6,
  },
  drawer: {
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: 58,
    backgroundColor: '#ffffff',
    borderWidth: 2,
    borderColor: '#c9a227',
    borderRadius: 12,
    padding: 12,
    zIndex: 20,
  },
  fullScreenDrawer: {
    top: 68,
    bottom: 58,
    left: 8,
    right: 8,
    borderRadius: 12,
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
    marginBottom: 8,
  },
  drawerTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0b3b2e',
  },
  closeText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0b3b2e',
  },
  infoLine: {
    fontSize: 13,
    color: '#132a13',
    marginBottom: 6,
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 54,
    backgroundColor: '#0b3b2e',
    borderTopWidth: 2,
    borderTopColor: '#c9a227',
    justifyContent: 'center',
    zIndex: 30,
  },
  bottomScrollRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    gap: 8,
  },
  bottomCompactBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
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
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 18,
  },
  modalCard: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#c9a227',
    padding: 16,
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
    marginBottom: 10,
  },
  receiptAmount: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0b3b2e',
    marginTop: 8,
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
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 7,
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
    borderRadius: 7,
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
    borderRadius: 7,
  },
  zoomResetText: {
    color: '#0b3b2e',
    fontWeight: '700',
    fontSize: 12,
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
  fullDeleteBtn: {
    backgroundColor: '#dc2626',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
});