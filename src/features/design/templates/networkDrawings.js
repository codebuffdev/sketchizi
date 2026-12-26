// Drawings about networks: systems as boxes with arrows, and boards with a worked example. Pure.
import { card, system } from "./architectureDrawing.js";
import { board, names } from "./boardParts.js";

export const NETWORK_SYSTEMS = {
  "dns-lookup": system("DNS lookup", "From a name to an address, one question at a time", "search", "entry", [
    card("own", 0, 0, "config", "file", "First look", "Own cache"),
    card("laptop", 0, 1, "other", "user", "Client", "www.example.com?"),
    card("site", 0, 2, "workload", "server", "At last", "Web server", "203.0.113.10"),
    card("cache", 1, 0, "config", "database", "Cache", "Asked before?", "Kept as long as the TTL"),
    card("resolver", 1, 1, "entry", "search", "Provider or public", "Resolver", "Asks for you"),
    card("root", 2, 0, "storage", "globe", "Root server", "Who does .com?"),
    card("top", 2, 1, "storage", "globe", ".com server", "Who does example?"),
    card("zone", 2, 2, "storage", "globe", "example.com server", "www is …10", "The one that knows"),
  ], [["laptop", "own"], ["laptop", "resolver"], ["laptop", "site"], ["resolver", "cache"], ["resolver", "root"], ["resolver", "top"], ["resolver", "zone"]]),
  "home-network": system("Home network", "Many devices behind one public address (NAT)", "server", "service", [
    card("laptop", 0, 0, "other", "user", "Wi-Fi", "Laptop", "192.168.1.10"),
    card("phone", 0, 1, "other", "user", "Wi-Fi", "Phone", "192.168.1.11"),
    card("printer", 0, 2, "other", "file", "Cable", "Printer", "192.168.1.12"),
    card("table", 1, 0, "config", "file", "NAT table", "Who asked what?", ".10 port 51000 → 40001", ".11 port 51000 → 40002"),
    card("router", 1, 1, "service", "split", "Router", "192.168.1.1", "Outside: 203.0.113.5"),
    card("dhcp", 1, 2, "service", "key", "DHCP", "Hands out addresses", "New device? Next free one"),
    card("site", 2, 0, "workload", "server", "Internet", "Web server", "Sees only 203.0.113.5"),
    card("provider", 2, 1, "entry", "globe", "Line", "Internet provider"),
  ], [["laptop", "router"], ["phone", "router"], ["printer", "router"], ["router", "table"], ["router", "dhcp"], ["router", "provider"], ["provider", "site"]]),
  "office-vlans": system("Office network", "One set of switches, several networks that cannot see each other (VLANs)", "server", "workload", [
    card("internet", 0, 0, "other", "globe", "Outside", "Internet"),
    card("firewall", 0, 1, "access", "shield", "Firewall", "Rules between VLANs", "Guests: internet only"),
    card("core", 0, 2, "workload", "split", "Core switch", "Trunk to all", "Each frame has a tag"),
    card("wifi", 1, 0, "service", "globe", "Access point", "Wi-Fi", "One name per VLAN"),
    card("floor", 1, 1, "workload", "split", "Switch", "Floor 1"),
    card("room", 1, 2, "workload", "split", "Switch", "Server room"),
    card("guests", 2, 0, "config", "user", "VLAN 20", "Guests", "10.0.20.0/24"),
    card("staff", 2, 1, "storage", "user", "VLAN 10", "Staff", "10.0.10.0/24"),
    card("servers", 2, 2, "entry", "server", "VLAN 30", "Servers", "10.0.30.0/24"),
  ], [["internet", "firewall"], ["firewall", "core"], ["core", "floor"], ["core", "room"], ["floor", "wifi"], ["wifi", "guests"], ["floor", "staff"], ["room", "servers"]]),
  "dmz": system("Two firewalls", "What the world may reach stands apart from what it may not (DMZ)", "shield", "access", [
    card("visitors", 0, 0, "other", "globe", "Outside", "Internet"),
    card("outer", 0, 1, "access", "shield", "Outer firewall", "Ports 443 and 25"),
    card("log", 0, 2, "storage", "file", "Log", "Who knocked?"),
    card("mail", 1, 0, "config", "mail", "In between", "Mail relay"),
    card("proxy", 1, 1, "config", "nginx", "In between", "Reverse proxy", "Holds no data"),
    card("inner", 1, 2, "access", "shield", "Inner firewall", "Only from the proxy", "Only to one port"),
    card("backup", 2, 0, "storage", "file", "Inside", "Backups"),
    card("db", 2, 1, "storage", "postgres", "Inside", "Database", "Only the app gets in"),
    card("app", 2, 2, "workload", "server", "Inside", "App servers"),
  ], [["visitors", "outer"], ["outer", "log", true], ["outer", "mail"], ["outer", "proxy"], ["proxy", "inner"], ["inner", "app"], ["app", "db"], ["db", "backup", true]]),
  "vpn": system("VPN", "A sealed tunnel through a network you do not trust", "key", "storage", [
    card("laptop", 0, 0, "other", "user", "In a café", "Laptop"),
    card("client", 0, 1, "storage", "key", "On the laptop", "VPN client", "Seals each packet"),
    card("wifi", 0, 2, "access", "globe", "Not trusted", "Open Wi-Fi", "Sees where to, not what"),
    card("signin", 1, 0, "access", "shield", "Sign-in", "Who is it?", "Key and a second step"),
    card("server", 1, 1, "storage", "key", "In the office", "VPN server", "Opens the packets"),
    card("internet", 1, 2, "access", "globe", "Not trusted", "Internet"),
    card("names", 2, 0, "workload", "search", "Inside", "Office DNS"),
    card("files", 2, 1, "workload", "file", "Inside", "Files"),
    card("apps", 2, 2, "workload", "server", "Inside", "Apps"),
  ], [["laptop", "client"], ["client", "wifi"], ["wifi", "internet"], ["internet", "server"], ["server", "signin"], ["server", "names"], ["server", "files"], ["server", "apps"]]),
  "load-balancer": system("Load balancer", "One address, many servers, and nobody notices when one falls over", "split", "entry", [
    card("users", 0, 0, "other", "user", "Clients", "Visitors"),
    card("balancer", 0, 1, "entry", "nginx", "Load balancer", "Reads the path", "Layer 4 sees only ports"),
    card("tls", 0, 2, "access", "key", "Certificate", "TLS ends here"),
    card("web", 1, 0, "config", "file", "Rule: /", "Web group"),
    card("api", 1, 1, "config", "file", "Rule: /api", "API group"),
    card("check", 1, 2, "access", "bell", "Every 5 seconds", "GET /health", "3 failures: out"),
    card("webs", 2, 0, "storage", "server", "Takes turns", "Web 1 and 2"),
    card("apis", 2, 1, "storage", "server", "Least busy first", "API 1 and 2"),
    card("down", 2, 2, "other", "stop", "No answer", "API 3", "Back when it answers"),
  ], [["users", "balancer"], ["balancer", "tls"], ["balancer", "web"], ["balancer", "api"], ["balancer", "check", true], ["web", "webs"], ["api", "apis"], ["check", "down", true]]),
};

const LAYERS = [["7  Application", "HTTP, DNS, mail", "entry"], ["6  Presentation", "formats, encryption", "entry"], ["5  Session", "who is talking", "entry"], ["4  Transport", "TCP, UDP: ports", "workload"],
  ["3  Network", "IP: routers", "storage"], ["2  Data link", "Ethernet, Wi-Fi: switches", "config"], ["1  Physical", "cables, light, radio", "access"]];

export const NETWORK_BOARDS = {
  "network-layers": board("Network layers", "Seven jobs, one on top of the other (OSI)", [
    ["Each layer packs the one above into its own", "envelope. The other side unpacks them."],
    ["Start at the bottom: cable, address, route,", "port, name. Then blame the app."],
    ["The internet lives with four: link, internet,", "transport, application (5 to 7 in one)."],
  ], ({ box, text }) => LAYERS.forEach(([name, what, tone], index) => { box(80, 126 + index * 61, 210, 54, name, tone, 18); text(310, 141 + index * 61, what, tone); }), names("How it works", "Finding a fault", "In real life")),
  "tcp-handshake": board("TCP handshake", "Three messages, then both know the other one listens", [
    ["Both pick a start number and say which byte", "they expect next. So nothing is lost or mixed."],
    ["No answer in time: send it again.", "Too much for the other side: slow down."],
    ["It takes a round trip before any data.", "Calls and games often use UDP instead."],
  ], ({ sequence }) => sequence([["Client", "workload"], ["Server", "storage"]], [[0, 1, "SYN: I start at 100", "workload"], [1, 0, "SYN + ACK: I start at 300, next 101", "storage"], [0, 1, "ACK: next 301", "workload"], [0, 1, "20 bytes, from 101", "config"], [1, 0, "ACK: next 121", "storage"], [0, 1, "FIN: I am done", "access"]]), names("The numbers", "When it goes wrong", "Good to know")),
  "tls-handshake": board("TLS handshake", "How a browser and a server agree on a secret in the open (HTTPS)", [
    ["The certificate shows whose server it is,", "signed by someone the browser trusts."],
    ["Both make the same key from the two halves.", "Who listens has the halves, not the key."],
    ["Version 1.3 needs one round trip.", "The name of the site is often still visible."],
  ], ({ sequence }) => sequence([["Browser", "workload"], ["Server", "storage"]], [[0, 1, "hello, my half of a key", "workload"], [1, 0, "my half, certificate, signature", "storage"], [0, 1, "checked: finished", "workload"], [0, 1, "sealed: GET /", "config", true], [1, 0, "sealed: 200 and the page", "config", true]]), names("Who are you?", "The secret", "Good to know")),
  "subnets": board("Subnets", "Cut 192.168.10.0/24 into four equal parts", [
    ["The number after / is how many bits are fixed.", "One bit more: half the addresses."],
    ["First address: the network itself. Last one:", "everybody (broadcast). So minus 2."],
    ["Leave room to grow, and never use the same", "range in two networks you may join."],
  ], ({ box, text, table }) => {
    box(80, 126, 512, 44, "/24: .0 – .255", "workload", 17);
    [[".0 – .63", "storage"], [".64 – .127", "service"], [".128 – .191", "config"], [".192 – .255", "entry"]].forEach(([part, tone], index) => box(80 + index * 128, 178, 124, 44, part, tone, 16));
    text(80, 242, "the first /26", "storage");
    [[".0", "network", "access"], [".1 – .62", "62 devices", "storage"], [".63", "broadcast", "access"]].reduce((x, [address, what, tone], index) => { const width = index === 1 ? 260 : 122; box(x, 272, width, 44, address, tone, 16); text(x + 8, 322, what, tone, 15); return x + width + 4; }, 80);
    table(80, 362, [100, 220, 160], [["size", "mask", "devices"], ["/24", "255.255.255.0", "254"], ["/25", "255.255.255.128", "126"], ["/26", "255.255.255.192", "62"], ["/27", "255.255.255.224", "30"]], { 3: "storage" }, 38);
  }, names("How it works", "Two are taken", "Watch out")),
  "open-a-page": board("What happens when you open a page?", "You type example.com and press Enter", [
    ["DNS 1, TCP 1, TLS 1, HTTP 1: four round", "trips before you see anything."],
    ["Servers near you (CDN), caching, fewer and", "smaller files, HTTP/3."],
    ["curl -v shows each step. In the browser:", "F12, Network, Timing."],
  ], ({ sequence }) => sequence([["DNS", "config"], ["Browser", "workload"], ["Server", "storage"]], [[1, 0, "example.com?", "workload"], [0, 1, "203.0.113.10", "config"], [1, 2, "TCP: hello?", "workload"], [2, 1, "hello", "storage"], [1, 2, "TLS: a key", "workload"], [2, 1, "certificate", "storage"], [1, 2, "GET /", "workload"], [2, 1, "200, the HTML", "storage"]]), names("Count the trips", "Make it faster", "See it yourself")),
  "http-message": board("HTTP request and answer", "Plain lines of text: first what, then details, then the content", [
    ["GET reads, POST creates, PUT replaces,", "PATCH changes, DELETE removes."],
    ["2xx fine, 3xx look elsewhere, 4xx your", "mistake, 5xx the server's mistake."],
    ["GET, PUT, DELETE: yes. POST: no, so send", "a key with it, or you order twice."],
  ], ({ box, text }) => {
    const lines = (y, tone, rows) => rows.forEach(([line, what], index) => { box(80, y + index * 46, 330, 40, line, tone, 16); text(424, y + 9 + index * 46, what, tone, 16); });
    text(80, 126, "request", "workload"); lines(154, "workload", [["POST /orders HTTP/1.1", "method and path"], ["Host: shop.example", "which site"], ["Authorization: Bearer …", "who you are"], ["{ \"item\": 7, \"count\": 2 }", "the content"]]);
    text(80, 356, "answer", "storage"); lines(384, "storage", [["HTTP/1.1 201 Created", "status"], ["Content-Type: application/json", "what it is"], ["{ \"order\": 42 }", "the content"]]);
  }, names("Methods", "Status", "Safe to send twice?")),
  "live-updates": board("Live updates", "Three ways to show something new without a reload", [
    ["News, progress, prices: server-sent events.", "Chat, games, drawing together: WebSocket."],
    ["New once a minute or less? Just ask again.", "Simple, and every server can do it."],
    ["Lines break: connect again, then ask what", "you missed. Wait longer each time."],
  ], ({ box, centre, arrow }) => [["Polling", "config", [[0, "new?"], [1, "no"], [0, "new?"], [1, "no"], [0, "new?"], [1, "yes: 5"]]], ["Server-sent events", "storage", [[0, "tell me"], [1, "3"], [1, "4"], [1, "5"], [1, "6"], [1, "7"]]], ["WebSocket", "workload", [[0, "open"], [1, "ok"], [0, "hi"], [1, "3"], [1, "4"], [0, "bye"]]]].forEach(([title, tone, calls], index) => {
    const x = 80 + index * 180;
    centre(x + 75, 136, title, tone); box(x, 160, 3, 386, "", "other"); box(x + 147, 160, 3, 386, "", tone);
    calls.forEach(([back, words], step) => { const y = 206 + step * 62; centre(x + 75, y - 13, words, tone, 15); arrow(back ? [[x + 145, y], [x + 6, y]] : [[x + 6, y], [x + 145, y]], tone); });
  }), names("Which one?", "Often enough", "Watch out")),
  "ports": board("Ports to know", "The address finds the machine, the port finds the program", [
    ["On the machine: ss -ltnp", "From outside: nc -vz host 443"],
    ["Refused: nothing listens there. Silence: a", "firewall. Works only locally: 127.0.0.1."],
    ["Databases and remote desktop. Bots try", "them within hours: use a VPN."],
  ], ({ table }) => table(80, 126, [90, 200, 110, 112], [["port", "what", "over", "to all?"], ["22", "SSH", "TCP", "better not"], ["25", "SMTP, mail", "TCP", "mail only"], ["53", "DNS", "UDP, TCP", "DNS only"], ["80", "HTTP", "TCP", "yes"], ["443", "HTTPS", "TCP, UDP", "yes"], ["3306", "MySQL", "TCP", "never"], ["3389", "Remote desktop", "TCP", "never"], ["5432", "PostgreSQL", "TCP", "never"], ["6379", "Redis", "TCP", "never"], ["27017", "MongoDB", "TCP", "never"]],
    { "1-3": "config", "2-3": "config", "3-3": "config", "4-3": "storage", "5-3": "storage", ...Object.fromEntries([6, 7, 8, 9, 10].map((row) => [`${row}-3`, "access"])) }, 38), names("Is it open?", "What it tells you", "Never open to the world")),
  "routing-table": board("Routing table", "Where does a packet for 10.0.2.7 go?", [
    ["All lines that fit are looked at. The one", "with the largest number after / wins."],
    ["0.0.0.0/0 fits everything: the way out, for", "all that has no better line."],
    ["ip route get 10.0.2.7 shows the choice.", "The answer needs a way back, too."],
  ], ({ table, box, text, arrow }) => {
    box(80, 126, 200, 48, "to: 10.0.2.7", "workload", 18); arrow([[180, 178], [180, 208]], "workload");
    table(80, 216, [150, 170, 90, 102], [["network", "next stop", "fits?", ""], ["10.0.1.0/24", "straight there", "no", ""], ["10.0.0.0/16", "10.0.1.2", "yes", "16 bits"], ["10.0.2.0/24", "10.0.1.3", "yes", "24 bits"], ["0.0.0.0/0", "10.0.1.1", "yes", "0 bits"]], { 3: "storage" }, 48);
    arrow([[180, 460], [180, 494]], "storage"); box(80, 502, 200, 48, "goes to 10.0.1.3", "storage", 18); text(296, 515, "24 is more than 16 and 0", "storage", 16);
  }, names("The rule", "The last resort", "Finding a fault")),
  "packet-trip": board("A packet through a router", "The letter stays the same, the envelope is new on each stretch", [
    ["MAC: only to the next stop, new each time.", "IP: from end to end (unless NAT is there)."],
    ["\"Who has 192.168.1.1?\" The router answers", "with its MAC. The laptop keeps it a while."],
    ["TTL drops by 1 at each router. At 0 it is", "thrown away: that is how traceroute works."],
  ], ({ box, arrow, table, centre }) => {
    [["Laptop", "workload"], ["Router", "config"], ["Server", "storage"]].forEach(([name, tone], index) => box(80 + index * 196, 132, 120, 56, name, tone, 18));
    arrow([[204, 160], [272, 160]], "workload"); arrow([[400, 160], [468, 160]], "storage"); centre(238, 204, "stretch 1", "workload", 15); centre(434, 204, "stretch 2", "storage", 15);
    table(80, 246, [112, 200, 200], [["", "stretch 1", "stretch 2"], ["MAC from", "laptop", "router, right side"], ["MAC to", "router, left side", "server"], ["IP from", "192.168.1.10", "192.168.1.10"], ["IP to", "10.0.5.20", "10.0.5.20"], ["TTL", "64", "63"]], { 1: "access", 2: "access", 3: "storage", 4: "storage", 5: "config" }, 50);
  }, names("Two addresses", "How it finds the MAC", "Good to know")),
  "cors": board("CORS", "A page on app.example wants data from api.example", [
    ["The browser, not the server. That is why", "curl works and your page does not."],
    ["The API must name your page. Or let your", "own server fetch it. The page cannot fix it."],
    ["With cookies, * is not allowed. And CORS", "does not replace a sign-in."],
  ], ({ sequence }) => sequence([["Browser", "workload"], ["api.example", "storage"]], [[0, 1, "OPTIONS: may app.example POST?", "workload", true], [1, 0, "Allow-Origin: app.example", "storage", true], [0, 1, "POST /orders", "workload"], [1, 0, "201 + Allow-Origin: app.example", "storage"], [0, 1, "GET, from a page on evil.example", "access"], [1, 0, "no header for it: browser hides it", "access"]]), names("Who says no?", "The fix", "Watch out")),
};
