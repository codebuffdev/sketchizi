/** Ways to send the link of a live session: [name, function that opens it]. */
export function inviteLinks(link, sessionName) {
  const name = String(sessionName || "").trim();
  const words = name ? `Join my Sketchizi collaboration: ${name}` : "Join my Sketchizi collaboration:";
  const open = (url) => () => { window.open(url, "_blank", "noopener,noreferrer"); };
  const mail = `I'd like you to join my Sketchizi collaboration.\n\nOpen this link to join:\n\n${link}`;
  return [
    ["WhatsApp", open(`https://wa.me/?text=${encodeURIComponent(`${words}\n\n${link}`)}`)],
    ["Email", open(`https://mail.google.com/mail/?view=cm&fs=1&su=${encodeURIComponent("Join my Sketchizi collaboration")}&body=${encodeURIComponent(mail)}`)],
    ["Telegram", open(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(words)}`)],
  ];
}
