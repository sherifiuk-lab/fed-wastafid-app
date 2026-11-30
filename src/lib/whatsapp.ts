import { toWhatsAppNumber } from './phone';

/** Chat with one number, message pre-filled. The user always presses send themselves. */
export function whatsAppChatUrl(phone: string, text: string): string {
  return `https://wa.me/${toWhatsAppNumber(phone)}?text=${encodeURIComponent(text)}`;
}

/** Let the user pick the chat. */
export function whatsAppShareUrl(text: string): string {
  return `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
}

export function openExternal(url: string): void {
  window.open(url, '_blank', 'noopener,noreferrer');
}
