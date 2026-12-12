export const getChatId = (uidA, uidB) => {
  if (!uidA || !uidB || typeof uidA !== 'string' || typeof uidB !== 'string') {
    console.error('ChatList.jsx: getChatId: Invalid inputs', { uidA, uidB });
    return null;
  }
  // Handle self-chat: if uidA equals uidB, use user-specific self-chat ID
  if (uidA === uidB) {
    return `yourself_${uidA}`;
  }
  if (uidA.includes('_') || uidB.includes('_')) {
    console.error('ChatList.jsx: getChatId: UID contains "_"', { uidA, uidB });
    return null;
  }
  return [String(uidA), String(uidB)].sort().join('_');
};
