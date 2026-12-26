"use strict";
{
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const money = (n) => "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  const priced = (pack) => typeof pack.price === "number" && pack.price > 0;
  const unitPrice = (pack) => (priced(pack) ? pack.price / pack.size : null);
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const te = (p) => `<span class="te" lang="te">${esc(p.te)}</span>`;
  const waLink = (text) => `https://wa.me/${STORE.whatsapp}?text=${encodeURIComponent(text)}`;
  const MAX = 99;
  const byId = new Map(PRODUCTS.map((p) => [p.id, p]));
  const inStock = (p) => p.inStock !== false;

  /* ---------- Browser storage (may be blocked, so never required) ---------- */
  const load = (store, key) => { try { return JSON.parse(window[store].getItem(key)) || {}; } catch { return {}; } };
  const save = (store, key, value) => { try { window[store].setItem(key, JSON.stringify(value)); } catch { /* cart still works until refresh */ } };

  /* ---------- Search ---------- */
  // Folds common spellings together: dhal/dal, noone/nune, masoor/masur, idly/idli.
  const fold = (s) => s.normalize("NFC").toLowerCase()
    .replace(/oo/g, "u").replace(/ee/g, "i").replace(/([bdgjkpst])h/g, "$1").replace(/w/g, "v").replace(/y\b/g, "i")
    .replace(/([a-z])\1+/g, "$1");
  const wordsOf = (s) => s.split(/[^\p{L}\p{M}\p{N}]+/u).map(fold).filter(Boolean);
  const index = new Map(PRODUCTS.map((p) => {
    const names = [p.name, p.te, p.category, ...p.search.split(",")].map(wordsOf);
    return [p.id, { words: new Set(names.flat()), joined: names.map((w) => w.join("")) }];
  }));
  const oneEdit = (a, b) => {
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
  };
  const score = (id, words) => {
    const { words: have, joined } = index.get(id), whole = words.join("");
    if (joined.includes(whole)) return 4;
    if (words.every((w) => have.has(w))) return 3;
    if (words.every((w) => [...have].some((h) => h.startsWith(w)))) return 2;
    return whole.length > 3 && joined.some((j) => j.includes(whole)) ? 1 : 0;
  };
  const typoMatch = (id, words) => {
    const { words: have, joined } = index.get(id), whole = words.join("");
    return (whole.length > 4 && joined.some((j) => oneEdit(j, whole))) ||
      words.every((w) => [...have].some((h) => h === w || (w.length > 3 && oneEdit(h, w))));
  };
  const search = (query) => {
    const words = wordsOf(query);
    if (!words.length) return query.trim() ? [] : PRODUCTS;
    const hits = PRODUCTS.map((p) => [p, score(p.id, words)]).filter((x) => x[1]).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
    return hits.length ? hits : PRODUCTS.filter((p) => typoMatch(p.id, words));
  };

  /* ---------- State ---------- */
  let category = "All";
  const chosen = {}; // product id -> selected pack index
  const cart = {}; // "id|pack label" -> quantity
  const CART_KEY = "om-sai-cart", DRAFT_KEY = "om-sai-details";
  const find = (key) => {
    const [id, label] = key.split("|"), product = byId.get(id);
    return { product, pack: product?.packs.find((k) => k.label === label) };
  };
  const readCart = () => {
    for (const k of Object.keys(cart)) delete cart[k];
    for (const [key, qty] of Object.entries(load("localStorage", CART_KEY))) {
      const { product, pack } = find(key);
      if (pack && inStock(product) && Number.isInteger(qty) && qty > 0) cart[key] = Math.min(qty, MAX);
    }
  };
  const lines = () => Object.entries(cart).map(([key, qty]) => {
    const { product, pack } = find(key);
    return { key, qty, product, pack, total: priced(pack) ? pack.price * qty : null };
  });
  const totals = () => {
    const all = lines();
    return { all, count: all.reduce((n, l) => n + l.qty, 0), sum: all.reduce((n, l) => n + (l.total ?? 0), 0), unpriced: all.filter((l) => l.total === null).length };
  };
  const totalText = (t) => (t.unpriced && t.unpriced === t.all.length ? "On request" : money(t.sum));
  const excludedText = (t) => `Excludes ${plural(t.unpriced, "item")} with price on request.`;

  /* ---------- Rendering ---------- */
  const stepper = (key, qty, product, pack) => {
    const what = esc(`${product.name}, ${pack.label}`);
    return `<div class="step" role="group" aria-label="Quantity of ${what}">
      <button type="button" data-act="less" data-key="${esc(key)}" aria-label="${qty === 1 ? "Remove" : "One less"} ${what}">−</button>
      <output>${qty}</output>
      <button type="button" data-act="more" data-key="${esc(key)}" aria-label="One more ${what}"${qty >= MAX ? " disabled" : ""}>+</button></div>`;
  };
  const buyRow = (p) => {
    const pack = p.packs[chosen[p.id] ?? 0], key = `${p.id}|${pack.label}`;
    const price = priced(pack)
      ? `<p class="price"><b>${money(pack.price)}</b><small>${money(Math.round(unitPrice(pack) * 100) / 100)} per ${pack.unit}</small></p>`
      : `<p class="price ask"><b>Price on request</b></p>`;
    const action = !inStock(p) ? `<span class="oos">Out of stock</span>`
      : cart[key] ? stepper(key, cart[key], p, pack)
      : `<button class="add" type="button" data-act="more" data-key="${esc(key)}" aria-label="Add to Cart: ${esc(p.name)}, ${pack.label}">Add to Cart</button>`;
    return price + action;
  };
  const card = (p) => `<li class="card${inStock(p) ? "" : " out"}">
    <img src="images/${p.id}.jpg" alt="${esc(p.name)}" width="600" height="450" loading="lazy">
    <div class="info"><h3>${esc(p.name)}${te(p)}</h3><p class="desc">${esc(p.desc)}</p></div>
    <div class="buy"><fieldset class="packs"><legend class="vh">Pack size for ${esc(p.name)}</legend>${p.packs.map((k, i) =>
      `<label><input type="radio" name="pack-${p.id}" data-pack="${p.id}" value="${i}"${i === (chosen[p.id] ?? 0) ? " checked" : ""}><span>${k.label}</span></label>`).join("")}</fieldset>
      <div class="row" data-row="${p.id}">${buyRow(p)}</div></div></li>`;

  const renderShop = () => {
    const query = $("q").value, sort = $("sort").value;
    let list = search(query).filter((p) => category === "All" || p.category === category);
    if (sort) {
      const value = (p) => unitPrice(p.packs[0]);
      list = [...list].sort((a, b) => {
        const x = value(a), y = value(b);
        if (x === null || y === null) return (x === null) - (y === null); // unpriced last
        return sort === "up" ? x - y : y - x;
      });
    }
    $("tabs").innerHTML = ["All", ...new Set(PRODUCTS.map((p) => p.category))].map((c) =>
      `<button type="button" data-act="tab" data-key="${c}" aria-pressed="${c === category}">${c}</button>`).join("");
    $("found").textContent = plural(list.length, "product") + (query.trim() ? ` for “${query.trim()}”` : "");
    $("grid").innerHTML = list.map(card).join("") ||
      `<li class="empty"><p>Nothing matches that search. Try another spelling, or ask us on WhatsApp.</p><button class="btn" type="button" data-act="reset">Show all products</button></li>`;
  };

  const renderCart = () => {
    const t = totals();
    document.querySelectorAll("[data-row]").forEach((el) => { el.innerHTML = buyRow(byId.get(el.dataset.row)); });
    $("count").textContent = t.count;
    $("count").hidden = !t.count;
    document.querySelector(".cartbtn").setAttribute("aria-label", `Open cart, ${t.count ? plural(t.count, "item") : "empty"}`);
    document.body.classList.toggle("has-cart", t.count > 0);
    $("viewcart").hidden = !t.count;
    $("viewcart").innerHTML = `<span>View Cart (${plural(t.count, "item")})</span><span>${totalText(t)}</span>`;
    const amount = (l) => (l.total === null ? "Price on request" : money(l.total));
    $("lines").innerHTML = t.all.map((l) => `<li class="line">
      <div><p class="nm">${esc(l.product.name)}${te(l.product)}</p><p class="pk">${l.pack.label}${priced(l.pack) ? `, ${money(l.pack.price)} each` : ""}</p></div>
      <p class="amt">${amount(l)}</p>
      <div class="ctl">${stepper(l.key, l.qty, l.product, l.pack)}<button class="textbtn" type="button" data-act="remove" data-key="${esc(l.key)}" aria-label="Remove ${esc(l.product.name)}, ${l.pack.label}">Remove</button></div></li>`).join("") ||
      `<li class="empty"><p>Your cart is empty.</p><button class="btn" type="button" data-act="close">Browse products</button></li>`;
    $("summary").innerHTML = t.all.map((l) => `<li class="sum"><div><p class="nm">${esc(l.product.name)}${te(l.product)}</p><p class="small">${l.pack.label} x ${l.qty}</p></div><b>${amount(l)}</b></li>`).join("");
    $("total").textContent = totalText(t);
    $("excluded").hidden = !t.unpriced;
    $("excluded").textContent = t.unpriced ? excludedText(t) : "";
    $("foot").hidden = !t.count;
    $("sent").hidden = true;
    if (!t.count) show("cart");
  };

  const show = (view) => {
    const pay = view === "checkout";
    $("cartView").hidden = pay; $("checkoutView").hidden = !pay;
    $("toCheckout").hidden = pay; $("sendBox").hidden = !pay; $("back").hidden = !pay;
    $("drawer").classList.toggle("pay", pay);
    $("drawerH").textContent = pay ? "Checkout" : "Your cart";
  };

  const setQty = (key, qty) => {
    const { product, pack } = find(key);
    if (qty > 0) cart[key] = Math.min(qty, MAX); else delete cart[key];
    save("localStorage", CART_KEY, cart);
    renderCart();
    $("live").textContent = qty > 0 ? `${product.name}, ${pack.label}: ${cart[key]} in cart` : `${product.name}, ${pack.label} removed from cart`;
  };

  /* ---------- Checkout ---------- */
  const FIELDS = ["name", "phone", "street", "area", "pin", "landmark", "note"];
  const val = (id) => $(id).value.replace(/\s+/g, " ").trim();
  const phone = () => {
    const d = val("phone").replace(/[\s().-]/g, "");
    return d.replace(/^(?:\+91|91(?=\d{10}$)|0(?=\d{10}$))/, "");
  };
  const pin = () => val("pin").replace(/\s/g, "");
  const RULES = {
    name: () => val("name").length < 2 && "Enter your full name.",
    phone: () => !val("phone") ? "Enter your mobile number." : !/^[6-9]\d{9}$/.test(phone()) && "Enter a 10-digit Indian mobile number starting with 6, 7, 8 or 9.",
    street: () => val("street").length < 3 && "Enter your house or flat number and street.",
    area: () => val("area").length < 2 && "Enter your area.",
    pin: () => !val("pin") ? "Enter your PIN code." : !/^[1-9]\d{5}$/.test(pin()) && "Enter a 6-digit PIN code.",
  };
  const check = (id) => {
    const message = RULES[id]?.() || "";
    if (RULES[id]) { $(id + "-e").textContent = message; $(id).setAttribute("aria-invalid", String(!!message)); }
    return !message;
  };
  const orderMessage = () => {
    const t = totals();
    const out = [`New Order - ${STORE.name}`];
    t.all.forEach((l, i) => out.push(`${i + 1}. ${l.product.name} (${l.product.te}), ${l.pack.label} x ${l.qty} = ${l.total === null ? "Price on request" : money(l.total)}`));
    out.push(`Estimated total: ${totalText(t)}${t.unpriced && t.unpriced < t.all.length ? ` (${excludedText(t).replace(".", "").replace("E", "e")})` : ""}`);
    out.push(`Name: ${val("name")}`, `Phone: ${phone()}`, `Address: ${val("street")}, ${val("area")}, ${pin()}`);
    if (val("landmark")) out.push(`Landmark: ${val("landmark")}`);
    if (val("note")) out.push(`Note: ${val("note")}`);
    return out.join("\n");
  };
  $("send").addEventListener("click", (e) => {
    const bad = Object.keys(RULES).filter((id) => !check(id));
    if (bad.length || !totals().count) { e.preventDefault(); if (bad.length) $(bad[0]).focus(); return; }
    e.currentTarget.href = waLink(orderMessage()); // the link itself opens WhatsApp, so popup blockers do not interfere
    $("sent").hidden = false;
  });
  $("checkoutView").addEventListener("submit", (e) => { e.preventDefault(); $("send").click(); });
  $("checkoutView").addEventListener("input", (e) => {
    if (e.target.getAttribute("aria-invalid") === "true") check(e.target.id);
    save("sessionStorage", DRAFT_KEY, Object.fromEntries(FIELDS.map((id) => [id, $(id).value])));
  });
  $("checkoutView").addEventListener("focusout", (e) => { if (e.target.value) check(e.target.id); });

  /* ---------- Events ---------- */
  const drawer = $("drawer");
  const ACTIONS = {
    more: (key) => setQty(key, (cart[key] || 0) + 1),
    less: (key) => setQty(key, (cart[key] || 0) - 1),
    remove: (key) => setQty(key, 0),
    tab: (key) => { category = key; renderShop(); },
    reset: () => { $("q").value = ""; category = "All"; renderShop(); $("q").focus(); },
    open: () => { show("cart"); if (!drawer.open) drawer.showModal(); $("drawerH").focus(); },
    close: () => drawer.close(),
    back: () => { show("cart"); $("drawerH").focus(); },
    checkout: () => { show("checkout"); $("checkoutView").scrollTop = drawer.scrollTop = 0; $("drawerH").focus(); },
    clear: () => {
      for (const k of Object.keys(cart)) delete cart[k];
      save("localStorage", CART_KEY, cart);
      renderCart();
      $("drawerH").focus();
    },
  };
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-act]");
    if (!el) { if (e.target === drawer) drawer.close(); return; }
    const { act, key } = el.dataset, box = el.closest(".row, #lines, #tabs");
    ACTIONS[act](key);
    if (box && !box.contains(document.activeElement)) { // keep keyboard focus after redrawing
      const all = [...box.querySelectorAll("[data-act]")];
      (all.find((b) => b.dataset.act === act && b.dataset.key === key) || all.find((b) => b.dataset.key === key) || (drawer.open ? $("drawerH") : all[0]))?.focus();
    }
  });
  $("grid").addEventListener("change", (e) => {
    const id = e.target.dataset.pack;
    if (!id) return;
    chosen[id] = Number(e.target.value);
    document.querySelector(`[data-row="${id}"]`).innerHTML = buyRow(byId.get(id));
  });
  $("sort").addEventListener("change", renderShop);
  const toShop = () => { if (Math.abs($("shop").getBoundingClientRect().top) > 200) $("shop").scrollIntoView(); };
  $("q").addEventListener("input", () => { if ($("q").value.trim()) { category = "All"; toShop(); } renderShop(); });
  $("searchForm").addEventListener("submit", (e) => { e.preventDefault(); $("q").blur(); $("shop").scrollIntoView(); });
  window.addEventListener("storage", (e) => { if (e.key === CART_KEY) { readCart(); renderCart(); } }); // other open tabs

  // A product without a photo gets simple line art instead of a broken image.
  const NO_PHOTO = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#FAF5E9"/><g fill="none" stroke="#8FA58A" stroke-width="3" stroke-linecap="round"><path d="M200 250V90"/><path d="M200 90c-14-16-14-34 0-50 14 16 14 34 0 50Z"/>' + [130, 170, 210].map((y) => `<path d="M200 ${y}c-34 0-44-22-46-40 28 0 46 14 46 40Zm0 0c34 0 44-22 46-40-28 0-46 14-46 40Z"/>`).join("") + "</g></svg>");
  $("grid").addEventListener("error", (e) => { if (e.target.tagName === "IMG" && e.target.src !== NO_PHOTO) e.target.src = NO_PHOTO; }, true);

  /* ---------- Store details and line art ---------- */
  const place = encodeURIComponent(STORE.address.join(", "));
  const tel = (n) => "tel:" + n.replace(/[^\d+]/g, "");
  document.querySelectorAll("[data-tel]").forEach((a) => { a.href = tel(STORE.phones[0]); a.setAttribute("aria-label", `Call ${STORE.phones[0]}`); });
  $("address").textContent = STORE.address.join("\n");
  $("phones").innerHTML = STORE.phones.map((n) => `<a href="${tel(n)}">${esc(n)}</a>`).join("");
  $("directions").href = `https://www.google.com/maps/dir/?api=1&destination=${place}`;
  $("map").src = `https://www.google.com/maps?q=${place}&output=embed`;
  $("bulk").href = waLink(`Bulk Enquiry - ${STORE.name}\nProducts and quantity: \nDelivery area: \nName: `);
  $("sample").hidden = !STORE.samplePrices;

  const grains = Array.from({ length: 17 }, (_, i) => {
    const t = i / 16, x = 62 + 92 * t * t, y = 215 - 330 * t + 215 * t * t, side = i % 2 ? 1 : -1, lean = 8 + 118 * t;
    return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(lean + side * 26).toFixed(0)})"><path d="M0 0C-7-8-6-19 0-26 6-19 7-8 0 0ZM0-26v-9"/></g>`;
  }).join("");
  document.querySelectorAll(".stalk").forEach((s) => {
    s.innerHTML = `<path d="M58 420C52 340 54 270 62 215 74 140 112 88 154 100"/><path d="M55 350C20 300 12 240 22 190 40 240 54 290 55 350ZM56 310C92 270 130 250 172 250 140 280 100 300 56 310Z"/>${grains}`;
  });

  const draft = load("sessionStorage", DRAFT_KEY);
  FIELDS.forEach((id) => { if (typeof draft[id] === "string") $(id).value = draft[id]; });
  readCart();
  renderShop();
  renderCart();
}
