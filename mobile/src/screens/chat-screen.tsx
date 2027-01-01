import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as Linking from 'expo-linking';
import { ArrowLeft, ArrowUp, ArrowUpRight, BookOpen, ChevronRight, Globe2, Maximize2, Menu, MoreHorizontal, Quote, X } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui';
import { ChatModeSelector } from '@/components/chat-mode-selector';
import { ChatProgress } from '@/components/chat-progress';
import { ConversationActions, ConversationSidebar } from '@/components/conversation-menu';
import { MarkdownText, markdownPlainText } from '@/components/markdown-text';
import { MessageTextSelection, messageTextProps } from '@/components/message-text-selection';
import { quickQuestions } from '@/data/mock';
import { fonts, radius } from '@/design/tokens';
import type { ChatMessage, ChatSource } from '@/domain/types';
import { webUrl } from '@/lib/links';
import { useApp } from '@/state/app-context';

function citationText(value?: string | null) {
  const text = value?.trim();
  return text && text.toLowerCase() !== 'none' ? text : null;
}

function sourceUrl(source: ChatSource) {
  const doi = citationText(source.doi);
  return webUrl(citationText(source.url) ?? (doi ? `https://doi.org/${encodeURI(doi).replace(/#/g, '%23').replace(/\?/g, '%3F')}` : null));
}

function sourceMeta(source: ChatSource) {
  if (source.source_type === 'research') return [citationText(source.journal) || 'Research paper', citationText(source.publication_year)].filter(Boolean).join(' · ');
  if (!source.url) return 'Web';
  return source.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0];
}

function sourceTitle(source: ChatSource, index: number) {
  if (source.source_type === 'research') return citationText(source.title) || citationText(source.doi) || `Research source ${index + 1}`;
  return citationText(source.title) || `Web source ${index + 1}`;
}

function SourceRow({ source, index, onExcerpt }: { source: ChatSource; index: number; onExcerpt: () => void }) {
  const { colors } = useApp();
  const url = sourceUrl(source);
  const research = source.source_type === 'research';
  const Icon = research ? BookOpen : Globe2;
  const title = sourceTitle(source, index);
  const preview = source.content?.trim().slice(0, 180).replace(/\s+/g, ' ');
  return (
    <View style={[styles.sourceRow, { backgroundColor: colors.card }]}>
      <View style={styles.sourceRowHeading}>
        <View style={styles.sourceKind}><Icon color={colors.tintText} size={16} strokeWidth={1.7} />
          <AppText tone="tint" numberOfLines={1} style={styles.sourceMeta}>{sourceMeta(source)}</AppText></View>
        <AppText tone="secondary" style={styles.sourceNumber}>{index + 1}</AppText>
      </View>
      <View style={styles.sourceRowBody}>
        <AppText weight="medium" numberOfLines={3} style={styles.sourceTitle}>{title}</AppText>
        {preview ? <AppText tone="secondary" numberOfLines={2} style={styles.sourcePreview}>{preview}</AppText> : null}
        <View style={styles.sourceRowActions}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Read excerpt from ${title}`} onPress={onExcerpt} style={({ pressed }) => [styles.sourceExcerptButton, styles.sourceReadButton, pressed && styles.pressed]}>
            <AppText tone="tint" weight="medium" style={styles.sourceActionText}>Read excerpt</AppText>
            <ChevronRight color={colors.tintText} size={15} />
          </Pressable>
          {url ? <Pressable accessibilityRole="link" accessibilityLabel={`Open source: ${title}`} hitSlop={4} onPress={() => void Linking.openURL(url).catch(() => undefined)} style={[styles.sourceLink, styles.sourceOpenButton]}>
            <ArrowUpRight color={colors.tintText} size={18} strokeWidth={1.8} />
          </Pressable> : null}
        </View>
      </View>
    </View>
  );
}

function SourceExcerpt({ source, index }: { source: ChatSource; index: number }) {
  const { colors } = useApp();
  const url = sourceUrl(source);
  const doi = citationText(source.doi);
  const author = citationText(source.author);
  const publisher = citationText(source.publisher);
  const license = citationText(source.license);
  const copyright = citationText(source.copyright_notice);
  const licenseUrl = webUrl(citationText(source.license_url));
  const Icon = source.source_type === 'research' ? BookOpen : Globe2;
  return <View style={styles.sourceExcerpt}>
    <View style={[styles.sourceDocument, { backgroundColor: colors.card }]}>
      <View style={styles.sourceDocumentHeading}>
        <Icon color={colors.tintText} size={18} strokeWidth={1.7} />
        <AppText tone="secondary" numberOfLines={2} style={styles.sourceDocumentMeta}>{sourceMeta(source)}</AppText>
      </View>
      <AppText selectable weight="medium" style={styles.sourceExcerptTitle}>{sourceTitle(source, index)}</AppText>
      {author ? <AppText selectable tone="secondary" style={styles.sourceOriginalLink}>{author}</AppText> : null}
      {publisher ? <AppText selectable tone="secondary" style={styles.sourceOriginalLink}>{publisher}</AppText> : null}
      {copyright ? <AppText selectable tone="secondary" style={styles.sourceOriginalLink}>{copyright}</AppText> : null}
      {license ? <AppText selectable tone="secondary" style={styles.sourceOriginalLink}>{license}</AppText> : null}
      {licenseUrl ? <Pressable accessibilityRole="link" accessibilityLabel="View source license" onPress={() => void Linking.openURL(licenseUrl).catch(() => undefined)} style={styles.sourceExcerptButton}>
        <AppText tone="tint" style={styles.sourceActionText}>View license</AppText>
      </Pressable> : null}
      {url ? <>
        <AppText selectable tone="secondary" style={styles.sourceOriginalLink}>{doi ? `DOI ${doi}` : url}</AppText>
        <Pressable accessibilityRole="link" accessibilityLabel="Open original source" onPress={() => void Linking.openURL(url).catch(() => undefined)} style={[styles.sourceOriginalButton, { borderTopColor: colors.separator }]}>
          <AppText tone="tint" weight="medium" style={styles.sourceActionText}>Open original source</AppText><ArrowUpRight color={colors.tintText} size={18} />
        </Pressable>
      </> : null}
    </View>
    <View style={styles.sourcePassage}>
      <View style={styles.sourcePassageHeading}><Quote color={colors.tintText} size={17} strokeWidth={1.6} /><AppText tone="tint" weight="medium" style={styles.sourceEyebrow}>RETRIEVED PASSAGE{source.page ? ` · PAGE ${source.page}` : ''}</AppText></View>
      <AppText selectable style={styles.sourceExcerptText}>{source.content?.trim() || 'No excerpt is available for this source.'}</AppText>
    </View>
  </View>;
}

function MessageSources({ sources }: { sources: ChatSource[] }) {
  const { colors } = useApp();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const close = () => { setOpen(false); setSelected(null); };
  const source = selected === null ? undefined : sources[selected];
  useFocusEffect(useCallback(() => () => { setOpen(false); setSelected(null); }, []));
  const label = `${sources.length} source${sources.length === 1 ? '' : 's'}`;
  return (
    <View style={styles.sources}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${label}`}
        onPress={() => setOpen(true)}
        accessibilityHint="View references and read excerpts from this answer."
        style={({ pressed }) => [styles.sourceToggle, pressed && styles.pressed]}>
        <BookOpen color={colors.tintText} size={17} strokeWidth={1.8} />
        <AppText tone="tint" weight="medium" style={styles.sourceToggleText}>{label}</AppText>
        <ChevronRight color={colors.tintText} size={16} />
      </Pressable>
      {open ? (
        <Modal animationType="fade" onRequestClose={() => selected === null ? close() : setSelected(null)} statusBarTranslucent transparent visible>
          <View accessibilityViewIsModal style={styles.sourceModal}>
            <Pressable accessibilityRole="button" accessibilityLabel="Close sources" onPress={close} style={[styles.sourceBackdrop, { backgroundColor: colors.overlay }]} />
            <SafeAreaView edges={['bottom']} style={[styles.sourceSheet, { backgroundColor: colors.background }]}>
              <View style={[styles.sourceHandle, { backgroundColor: colors.controlBorder }]} />
              <View style={styles.sourceSheetHeader}>
                {source ? <Pressable accessibilityRole="button" accessibilityLabel="Back to sources" onPress={() => setSelected(null)} style={styles.sourceLink}><ArrowLeft color={colors.tintText} size={20} /></Pressable>
                  : null}
                <AppText accessibilityRole="header" weight="medium" style={styles.sourceSheetTitle}>{selected === null ? label : `Source ${selected + 1} of ${sources.length}`}</AppText>
                <Pressable accessibilityRole="button" accessibilityLabel="Close sources" onPress={close} style={styles.sourceLink}><X color={colors.textSecondary} size={20} /></Pressable>
              </View>
              <ScrollView key={selected ?? 'list'} contentContainerStyle={styles.sourceList}>
                {source ? <SourceExcerpt source={source} index={selected ?? 0} /> : sources.map((source, index) => <SourceRow key={`${source.document_id ?? source.doi ?? source.url ?? 'source'}-${index}`} source={source} index={index} onExcerpt={() => setSelected(index)} />)}
              </ScrollView>
            </SafeAreaView>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

function MessageContent({ message, onSelectText }: { message: ChatMessage; onSelectText?: () => void }) {
  if (message.pending && !message.text) return null;
  if (message.role === 'assistant') return <MarkdownText onSelectText={onSelectText}>{message.text}</MarkdownText>;
  return <AppText {...messageTextProps(onSelectText)} style={styles.messageText}>{message.text}</AppText>;
}

function ChatBubble({ message, onSelectText }: { message: ChatMessage; onSelectText?: () => void }) {
  const { colors } = useApp();
  const fromUser = message.role === 'user';
  return (
    <View style={[styles.message, fromUser ? styles.userWrap : styles.assistantWrap]}>
      {!fromUser ? <AppText tone="tint" weight="medium" style={styles.responseName}>Arcel</AppText> : null}
      <View style={[styles.bubble, fromUser ? [styles.userBubble, { backgroundColor: colors.tintSoft }] : styles.assistantBubble]}>
        <MessageContent message={message} onSelectText={onSelectText} />
        {!fromUser && message.pending && !message.text ? <ChatProgress stage={message.progress} /> : null}
      </View>
      {message.basis ? <AppText selectable tone="secondary" style={styles.basis}>Based on: {message.basis}</AppText> : null}
      {!fromUser && message.sources?.length ? <MessageSources sources={message.sources} /> : null}
    </View>
  );
}

function QuickQuestions({ context, compact }: { context?: string; compact?: boolean }) {
  const { colors, sendChat } = useApp();
  return (
    <View style={styles.quickArea}>
      {!compact ? <View style={styles.welcome}>
        <AppText accessibilityRole="header" weight="medium" style={styles.welcomeTitle}>What’s on your mind?</AppText>
        <AppText tone="secondary" style={styles.welcomeCopy}>Ask about your training plan or dig into the research.</AppText>
      </View> : null}
      <AppText tone="secondary" weight="medium" style={styles.quickTitle}>Suggested questions</AppText>
      <View style={[styles.quickList, { backgroundColor: colors.card }]}>
        {(compact ? quickQuestions.slice(0, 2) : quickQuestions).map((question, index) => (
          <Pressable accessibilityRole="button" accessibilityLabel={question} accessibilityHint="Send this question to Arcel."
            key={question} onPress={() => void sendChat(question, context)}
            style={({ pressed }) => [styles.quick, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.separator }, pressed && styles.pressed]}>
            <AppText style={styles.quickText}>{question}</AppText>
            <ArrowUpRight color={colors.tintText} size={18} strokeWidth={1.7} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function Composer({ draft, busy, onChange, onSubmit }: { draft: string; busy: boolean; onChange: (value: string) => void; onSubmit: () => void }) {
  const { colors } = useApp();
  const canSend = Boolean(draft.trim()) && !busy;
  return (
    <View style={[styles.composerWrap, { backgroundColor: colors.background }]}>
      <View style={[styles.composer, { backgroundColor: colors.card, borderColor: colors.separator }]}>
        <TextInput value={draft} onChangeText={onChange} onSubmitEditing={onSubmit} placeholder="Ask a training question…" placeholderTextColor={colors.textTertiary}
          selectionColor={colors.tint} style={[styles.input, { color: colors.text }]} multiline maxLength={800} accessibilityLabel="Message Arcel" />
        <View style={styles.composerActions}>
          <ChatModeSelector />
          <Pressable accessibilityRole="button" accessibilityLabel="Send message" accessibilityState={{ disabled: !canSend }}
            onPress={onSubmit} disabled={!canSend} style={({ pressed }) => [styles.send, { backgroundColor: canSend ? colors.strong : colors.fill }, pressed && styles.pressed]}>
            <ArrowUp color={canSend ? colors.strongText : colors.textTertiary} size={20} strokeWidth={2} />
          </Pressable>
        </View>
      </View>
      <AppText tone="secondary" style={styles.disclaimer}>Training guidance, not medical care.</AppText>
    </View>
  );
}

type WindowControls = { compact?: boolean; onExpand?: () => void; onClose?: () => void };

function ChatHeader({ onMenu, onOptions, compact, onExpand, onClose }: WindowControls & { onMenu: () => void; onOptions: () => void }) {
  const { colors, chatTitle, activeConversationId } = useApp();
  return <View style={[styles.header, compact && styles.compactHeader]}>
    {!compact ? <Pressable accessibilityRole="button" accessibilityLabel="Open conversations" onPress={onMenu} style={styles.headerButton}><Menu color={colors.text} size={21} strokeWidth={1.7} /></Pressable> : null}
    <AppText accessibilityRole="header" weight="medium" style={styles.title} numberOfLines={compact ? 1 : 2}>{chatTitle}</AppText>
    {compact ? <Pressable accessibilityRole="button" accessibilityLabel="Expand chat" onPress={onExpand} style={styles.headerButton}><Maximize2 color={colors.text} size={19} /></Pressable>
      : activeConversationId ? <Pressable accessibilityRole="button" accessibilityLabel="Conversation options" onPress={onOptions} style={styles.headerButton}><MoreHorizontal color={colors.text} size={22} /></Pressable> : null}
    {onClose ? <Pressable accessibilityRole="button" accessibilityLabel="Close chat" onPress={onClose} style={styles.headerButton}><X color={colors.textSecondary} size={21} /></Pressable> : null}
  </View>;
}

function ChatHistory({ context, compact, onSelectText }: { context?: string; compact?: boolean; onSelectText: (message: ChatMessage) => void }) {
  const { colors, chatMessages, chatBusy, chatLoading, chatError, hasOlderMessages, refreshChat } = useApp();
  const busy = chatBusy || chatLoading;
  return <>
    {chatError ? <Pressable accessibilityRole="button" disabled={busy} onPress={() => void refreshChat()} style={[styles.historyNotice, { backgroundColor: colors.fill }]}><AppText style={styles.historyNoticeText}>{chatError} Tap to reload.</AppText></Pressable> : null}
    {hasOlderMessages ? <Pressable accessibilityRole="button" disabled={busy} onPress={() => void refreshChat(true)} style={styles.historyMore}><AppText tone="tint" style={styles.historyNoticeText}>Load older messages</AppText></Pressable> : null}
    {chatLoading ? <ActivityIndicator color={colors.tint} /> : null}
    {chatMessages.map((message) => <ChatBubble key={message.id} message={message}
      onSelectText={Platform.OS === 'ios' ? () => onSelectText(message) : undefined} />)}
    {!chatLoading && !chatError && chatMessages.length === 0 ? <QuickQuestions context={context} compact={compact} /> : null}
  </>;
}

export default function ChatScreen({ compact, onExpand, onClose }: WindowControls = {}) {
  const params = useLocalSearchParams<{ context?: string }>();
  const context = Array.isArray(params.context) ? params.context[0] : params.context;
  const { colors, authSession, chatDraft: chatDraftRef, chatMessages, chatBusy, chatLoading, sendChat, refreshConversations, openConversation, activeConversationId } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const changeDraft = (value: string) => { chatDraftRef.current = value; setDraft(value); };
  const [selection, setSelection] = useState<{ text: string; userId?: string; conversationId: string | null } | null>(null);
  const userId = authSession?.user.id;
  const busy = chatBusy || chatLoading;
  const hasMessages = chatMessages.length > 0;
  const scrollRef = useRef<ScrollViewInstance>(null);
  const focused = useRef(false);
  const following = useRef(true);
  const scrollContext = useRef({ activeConversationId, userId, hasMessages });
  const followContent = useCallback(() => {
    if (!focused.current || !following.current) return;
    // Layout drives following; streamed tokens never queue native scroll animations.
    if (scrollContext.current.hasMessages) scrollRef.current?.scrollToEnd({ animated: false });
    else scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, []);
  useEffect(() => {
    const previous = scrollContext.current;
    // A new chat receives its first server ID during streaming, not a user switch.
    const switched = (previous.activeConversationId !== null && previous.activeConversationId !== activeConversationId)
      || previous.userId !== userId;
    scrollContext.current = { activeConversationId, userId, hasMessages };
    if (switched) setDraft(chatDraftRef.current);
    if (switched || !hasMessages || !previous.hasMessages) following.current = true;
    if (switched || hasMessages !== previous.hasMessages) followContent();
  }, [activeConversationId, chatDraftRef, followContent, hasMessages, userId]);
  // Resizing keeps this screen mounted; route focus only dismisses auxiliary menus.
  useFocusEffect(useCallback(() => {
    focused.current = true;
    setDraft(chatDraftRef.current);
    setMenuOpen(false); setOptionsOpen(false); setSelection(null);
    followContent();
    return () => { focused.current = false; setSelection(null); };
  }, [chatDraftRef, followContent]));
  const selectConversation = (id?: string, title?: string) => {
    following.current = true;
    openConversation(id, title); changeDraft(''); setMenuOpen(false); setSelection(null);
    followContent();
  };
  const selectText = (message: ChatMessage) => {
    Keyboard.dismiss();
    // Snapshot once so incoming tokens cannot move the user's selection handles.
    setSelection({ text: message.role === 'assistant' ? markdownPlainText(message.text) : message.text,
      userId, conversationId: activeConversationId });
  };
  const submit = () => { if (!draft.trim() || busy) return; const message = draft; following.current = true; changeDraft(''); void sendChat(message, context); };

  return (
    <View style={[styles.safe, { backgroundColor: colors.background }]}>
      {selection && selection.userId === userId && selection.conversationId === activeConversationId
        ? <MessageTextSelection text={selection.text} onClose={() => setSelection(null)} /> : null}
      {optionsOpen ? <ConversationActions onClose={() => setOptionsOpen(false)} /> : null}
      {menuOpen ? <ConversationSidebar onClose={() => setMenuOpen(false)} onSelect={selectConversation} /> : null}
        <ChatHeader compact={compact} onExpand={onExpand} onClose={onClose} onMenu={() => { setMenuOpen(true); void refreshConversations(); }} onOptions={() => setOptionsOpen(true)} />
        <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.messages, compact && styles.compactMessages]} showsVerticalScrollIndicator={false}
          onContentSizeChange={followContent} onLayout={followContent} scrollEventThrottle={100}
          onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
            following.current = contentSize.height - layoutMeasurement.height - contentOffset.y <= 96;
          }}>
          <ChatHistory context={context} compact={compact} onSelectText={selectText} />
        </ScrollView>
        <Composer draft={draft} busy={busy} onChange={changeDraft} onSubmit={submit} />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  pressed: { opacity: 0.68 },
  header: { minHeight: 56, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', gap: 4 },
  compactHeader: { minHeight: 48, paddingLeft: 20 },
  headerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 18, lineHeight: 24, letterSpacing: -0.4 },
  messages: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: 20, gap: 22, flexGrow: 1 },
  compactMessages: { paddingVertical: 12, gap: 16 },
  message: { maxWidth: '100%' },
  userWrap: { alignSelf: 'flex-end', alignItems: 'flex-end', maxWidth: '90%' },
  assistantWrap: { alignSelf: 'stretch', alignItems: 'flex-start' },
  responseName: { fontSize: 13, lineHeight: 18, marginBottom: 6 },
  bubble: { minHeight: 32, maxWidth: '100%' },
  userBubble: { borderRadius: radius.card, borderBottomRightRadius: 6, paddingHorizontal: 16, paddingVertical: 12 },
  assistantBubble: { alignSelf: 'stretch' },
  messageText: { fontSize: 15, lineHeight: 23 },
  basis: { fontSize: 12, lineHeight: 18, marginTop: 10 },
  sources: { marginTop: 4 },
  sourceToggle: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  sourceToggleText: { fontSize: 14, lineHeight: 20 },
  sourceModal: { flex: 1, justifyContent: 'flex-end' },
  sourceBackdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  sourceSheet: { width: '100%', maxWidth: 640, alignSelf: 'center', maxHeight: '86%', borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  sourceHandle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginTop: 10 },
  sourceSheetHeader: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 20, paddingRight: 8 },
  sourceEyebrow: { fontSize: 11, lineHeight: 16, letterSpacing: 0.8, flexShrink: 1 },
  sourceSheetTitle: { flex: 1, fontSize: 20, lineHeight: 26, letterSpacing: -0.4 },
  sourceList: { paddingHorizontal: 20, paddingBottom: 20, gap: 12 },
  sourceRow: { borderRadius: radius.card, padding: 16, paddingBottom: 6 },
  sourceRowHeading: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sourceKind: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  sourceRowBody: { gap: 8, marginTop: 8 },
  sourceNumber: { fontSize: 13, lineHeight: 18, fontVariant: ['tabular-nums'] },
  sourceTitle: { fontSize: 17, lineHeight: 23, letterSpacing: -0.3 },
  sourceMeta: { flexShrink: 1, fontSize: 12, lineHeight: 17 },
  sourcePreview: { fontSize: 13, lineHeight: 20 },
  sourceRowActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sourceReadButton: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: 4 },
  sourceActionText: { fontSize: 14, lineHeight: 20, flexShrink: 1 },
  sourceLink: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  sourceOpenButton: { marginRight: -10 },
  sourceExcerptButton: { minHeight: 44, justifyContent: 'center' },
  sourceExcerpt: { gap: 20 },
  sourceDocument: { borderRadius: radius.card, padding: 16 },
  sourceDocumentHeading: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  sourceDocumentMeta: { flex: 1, fontSize: 13, lineHeight: 18 },
  sourceExcerptTitle: { fontSize: 21, lineHeight: 27, letterSpacing: -0.5 },
  sourceOriginalLink: { fontSize: 13, lineHeight: 19, marginTop: 8 },
  sourceOriginalButton: { minHeight: 44, paddingTop: 8, marginTop: 12, borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  sourcePassage: { gap: 10 },
  sourcePassageHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sourceExcerptText: { fontSize: 15, lineHeight: 25 },
  quickArea: { gap: 10 },
  welcome: { gap: 8, paddingTop: 8, paddingBottom: 16 },
  welcomeTitle: { fontSize: 28, lineHeight: 35, letterSpacing: -0.8 },
  welcomeCopy: { fontSize: 15, lineHeight: 22 },
  quickTitle: { fontSize: 14, lineHeight: 20 },
  quickList: { paddingHorizontal: 16, borderRadius: radius.card },
  quick: { minHeight: 52, paddingVertical: 13, flexDirection: 'row', alignItems: 'center', gap: 12 },
  quickText: { fontSize: 14, lineHeight: 21, flex: 1 },
  historyNotice: { padding: 16, borderRadius: radius.card },
  historyNoticeText: { fontSize: 13, lineHeight: 20 },
  historyMore: { minHeight: 44, justifyContent: 'center', alignSelf: 'center' },
  composerWrap: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 8, paddingBottom: Platform.OS === 'ios' ? 5 : 12 },
  composer: { borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, gap: 4, padding: 8 },
  input: { minHeight: 40, maxHeight: 104, fontFamily: fonts.regular, fontSize: 16, lineHeight: 22, paddingHorizontal: 8, paddingVertical: 8 },
  composerActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  disclaimer: { fontSize: 11, lineHeight: 16, textAlign: 'center', marginTop: 6 },
});
