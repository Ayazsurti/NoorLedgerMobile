import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';

export type SenderRole = 'user' | 'trusty';

export interface ChatMessage {
  id: string;
  senderName: string;
  senderRole: SenderRole;
  text: string;
  createdAt: string;
}

interface Props {
  currentUserName: string;
  currentRole: SenderRole;
  messages: ChatMessage[];
  onSendMessage: (text: string) => Promise<void> | void;
}

export default function ChatTabScreen({
  currentUserName,
  currentRole,
  messages,
  onSendMessage,
}: Props) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const handleSend = async () => {
    const trimmed = draft.trim();
    if (!trimmed || sending) return;
    setSending(true);
    try {
      await onSendMessage(trimmed);
      setDraft('');
    } finally {
      setSending(false);
    }
  };

  const renderItem = ({ item }: { item: ChatMessage }) => {
    const isMine = item.senderRole === currentRole;
    const isTrusty = item.senderRole === 'trusty';

    return (
      <View
        style={[
          styles.bubble,
          isMine ? styles.myBubble : styles.otherBubble,
        ]}
      >
        <View style={styles.headerRow}>
          <Text style={styles.senderName}>{item.senderName}</Text>
          <View
            style={[
              styles.roleBadge,
              isTrusty ? styles.trustyBadge : styles.userBadge,
            ]}
          >
            <Text
              style={[
                styles.roleBadgeText,
                isTrusty ? styles.trustyBadgeText : styles.userBadgeText,
              ]}
            >
              {isTrusty ? 'TRUSTY' : 'USER'}
            </Text>
          </View>
        </View>

        <Text style={styles.messageText}>{item.text}</Text>
        <Text style={styles.timeText}>{item.createdAt}</Text>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.topBar}>
        <Text style={styles.topTitle}>Trust Chat</Text>
        <Text style={styles.topSubtitle}>
          Logged in as {currentUserName} ({currentRole.toUpperCase()})
        </Text>
      </View>

      <FlatList
        data={messages}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.listContent}
      />

      <View style={styles.inputBar}>
        <TextInput
          style={styles.input}
          value={draft}
          onChangeText={setDraft}
          placeholder="Message likhein..."
          placeholderTextColor="#7A869A"
          multiline
        />
        <TouchableOpacity
          style={[styles.sendBtn, (!draft.trim() || sending) && styles.sendBtnDisabled]}
          onPress={handleSend}
          disabled={!draft.trim() || sending}
        >
          <Text style={styles.sendBtnText}>Send</Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4F6F9' },
  topBar: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E9F0',
  },
  topTitle: { fontSize: 18, fontWeight: '700', color: '#111827' },
  topSubtitle: { fontSize: 12, color: '#6B7280', marginTop: 2 },
  listContent: { padding: 12, gap: 10 },
  bubble: {
    maxWidth: '84%',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
  },
  myBubble: {
    alignSelf: 'flex-end',
    backgroundColor: '#EBF5FF',
    borderColor: '#BFDBFE',
  },
  otherBubble: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderColor: '#E5E7EB',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  senderName: { fontSize: 13, fontWeight: '700', color: '#111827' },
  roleBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
  },
  trustyBadge: { backgroundColor: '#FEF3C7' },
  userBadge: { backgroundColor: '#DBEAFE' },
  roleBadgeText: { fontSize: 10, fontWeight: '700' },
  trustyBadgeText: { color: '#92400E' },
  userBadgeText: { color: '#1E40AF' },
  messageText: { fontSize: 14, color: '#1F2937', lineHeight: 20 },
  timeText: {
    fontSize: 10,
    color: '#6B7280',
    marginTop: 4,
    alignSelf: 'flex-end',
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    padding: 10,
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E5E9F0',
  },
  input: {
    flex: 1,
    minHeight: 42,
    maxHeight: 110,
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    color: '#111827',
  },
  sendBtn: {
    backgroundColor: '#0F766E',
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 10,
  },
  sendBtnDisabled: { opacity: 0.5 },
  sendBtnText: { color: '#FFFFFF', fontWeight: '700' },
});