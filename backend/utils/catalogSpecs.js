const DEVICE_ROLES = [
  'laptop',
  'desktop',
  'smartphone',
  'tablet',
  'audio',
  'camera',
  'tv',
  'wearable',
  'accessory',
  'other',
];

function matchRoleFromText(text) {
  if (!text) return null;
  if (/\b(headphones?|earbuds?|airpods|quietcomfort|wh-1000[a-z0-9]*|audio|speakers?)\b/.test(text)) return 'audio';
  if (/\b(watch(es)?|wearables?|fitness trackers?)\b/.test(text)) return 'wearable';
  if (/\b(cameras?|gopro|eos r\d+|alpha|a7[a-z0-9]*|mirrorless)\b/.test(text)) return 'camera';
  if (/\b(oled tvs?|qled tvs?|smart tvs?|tvs?|televisions?|monitors?)\b/.test(text)) return 'tv';
  if (/\b(hubs?|docks?|chargers?|adapters?|cables?|mouse|mice|keyboards?|ssd|stands?|cases?|accessories|microphones?|mics?|webcams?|speakerphones?)\b/.test(text)) {
    return 'accessory';
  }
  if (/\b(iphone\s*\d*[a-z]*|smartphones?|galaxy s\d+|pixel \d+|phones?)\b/.test(text)) return 'smartphone';
  if (/\b(ipads?|tablets?|galaxy tab|surface pro)\b/.test(text)) return 'tablet';
  if (/\b(gaming pcs?|desktops?|cyberpowerpc|imac|mac mini|towers?)\b/.test(text)) return 'desktop';
  if (/\b(laptops?|macbooks?|xps|surface laptop|gram|predator|razer blade|thinkpads?|notebooks?)\b/.test(text) || text.includes('computers')) {
    return 'laptop';
  }
  return null;
}

function inferDeviceRole(product) {
  if (product?.deviceRole && DEVICE_ROLES.includes(product.deviceRole)) {
    return product.deviceRole;
  }

  const nameText = String(product?.name || '').toLowerCase();
  const fullText = `${product?.name || ''} ${product?.description || ''} ${product?.category || ''}`.toLowerCase();

  return matchRoleFromText(nameText) || matchRoleFromText(fullText) || 'other';
}

function inferEcosystem(product) {
  const brand = String(product?.brand || '').toLowerCase();
  const text = `${product?.name || ''} ${product?.description || ''}`.toLowerCase();

  if (brand === 'apple' || /\b(iphone|macbook|ipad|airpods|apple watch)\b/.test(text)) return 'Apple';
  if (brand === 'samsung' || /\bgalaxy\b/.test(text)) return 'Samsung / Android';
  if (brand === 'microsoft' || /\b(windows|surface|rtx|gtx|intel core|predator|razer|cyberpowerpc|xps)\b/.test(text)) {
    return 'Windows / USB-C';
  }
  if (brand === 'sony' || brand === 'bose') return 'Universal Bluetooth / USB-C';
  if (brand === 'canon' || brand === 'gopro') return 'Creator Imaging';
  return product?.brand ? `${product.brand} / Universal` : 'Universal';
}

function deriveRoleSpecsAndInsights(product, role, ecosystem) {
  const name = product?.name || 'This device';
  const desc = String(product?.description || '');
  const isGaming = /\b(gaming|rtx|gtx|predator|razer|cyberpowerpc)\b/i.test(`${name} ${desc}`);
  const isMac = ecosystem === 'Apple';

  switch (role) {
    case 'laptop':
      return {
        specs: {
          ecosystem,
          ports: isMac ? ['Thunderbolt / USB-C', '3.5mm Audio'] : ['USB-C', 'USB-A', 'HDMI / Audio'],
          wattage: isGaming ? 180 : 65,
          connectivity: ['Wi-Fi 6', 'Bluetooth'],
          displaySize: /\b17\b/.test(name) ? '17"' : /\b15\b/.test(name) ? '15"' : '13"-14"',
          highlights: isGaming
            ? ['Dedicated RTX/GTX graphics', 'High-refresh gaming workflow']
            : ['Portable productivity', 'All-day battery class'],
          compatibilityTags: isMac ? ['usb-c', 'apple-ecosystem', 'bluetooth-audio'] : ['usb-c', 'hdmi', 'bluetooth-audio'],
        },
        defaultInsights: {
          bestFitFor: isGaming
            ? ['1080p/1440p gaming and GPU acceleration', 'Users wanting portable power over ultra-light weight']
            : ['Remote engineers, students, and travel productivity', 'Multitasking with external displays and wireless audio'],
          skipIf: isGaming
            ? ['You need whisper-quiet fans or 10+ hour unplugged battery', 'You prefer sub-3lb ultrabook portability']
            : ['You play heavy AAA 3D games or train local CUDA models', 'You need abundant legacy USB-A ports without a hub'],
          missingInBoxNotes: isMac
            ? 'Consider pairing a USB-C multi-port hub and Bluetooth ANC headphones for travel desks.'
            : 'Pair with a compact mouse or noise-cancelling headset for extended desk sessions.',
        },
      };
    case 'desktop':
      return {
        specs: {
          ecosystem: 'Windows / Desktop',
          ports: ['DisplayPort', 'HDMI', 'Multiple USB-A / USB-C', 'Ethernet'],
          wattage: 600,
          connectivity: ['Ethernet', 'Wi-Fi', 'Bluetooth'],
          displaySize: 'External monitor required',
          highlights: ['Full desktop thermal headroom', 'Upgradeable tower layout'],
          compatibilityTags: ['hdmi', 'displayport', 'ethernet', 'bluetooth-audio'],
        },
        defaultInsights: {
          bestFitFor: ['Home gaming & creator workstations', 'Buyers planning future GPU/RAM upgrades'],
          skipIf: ['You need portability between home, campus, or travel', 'You do not already own a monitor, keyboard, or TV display'],
          missingInBoxNotes: 'Requires an external monitor or HDMI TV plus speakers/headphones if none are owned.',
        },
      };
    case 'audio':
      return {
        specs: {
          ecosystem,
          ports: ['USB-C Charging', '3.5mm / Wireless'],
          wattage: 10,
          connectivity: ['Bluetooth Multipoint', 'Active Noise Cancellation'],
          displaySize: 'N/A',
          highlights: ['Active Noise Cancellation', 'Multi-device wireless pairing'],
          compatibilityTags: ['bluetooth-audio', 'usb-c', 'cross-platform'],
        },
        defaultInsights: {
          bestFitFor: ['Flights, open offices, and deep-focus coding', 'Switching seamlessly between phone and laptop'],
          skipIf: ['You demand uncompressed wired studio monitoring over convenience', 'You dislike over-ear clamping warmth'],
          missingInBoxNotes: 'Works out of the box across Apple, Windows, and Android via Bluetooth.',
        },
      };
    case 'camera':
      return {
        specs: {
          ecosystem,
          ports: ['USB-C', 'Micro/Full HDMI', 'SD / microSD Slot'],
          wattage: 18,
          connectivity: ['Wi-Fi Transfer', 'Bluetooth'],
          displaySize: '3" Articulating LCD',
          highlights: ['Interchangeable lens or rugged stabilized capture', '4K creator workflow'],
          compatibilityTags: ['sd-storage', 'usb-c', 'creator-rig'],
        },
        defaultInsights: {
          bestFitFor: ['YouTube, travel photography, and crisp 4K video', 'Creators pairing footage with a capable laptop'],
          skipIf: ['You prefer zero-setup pocket smartphone photography', 'You are unwilling to manage SD cards and lenses'],
          missingInBoxNotes: 'Confirm you have high-speed SD/microSD cards and a laptop/tablet with enough storage for editing.',
        },
      };
    case 'tablet':
      return {
        specs: {
          ecosystem,
          ports: ['USB-C'],
          wattage: 30,
          connectivity: ['Wi-Fi', 'Bluetooth', 'Stylus Support'],
          displaySize: '11"-12.9"',
          highlights: ['Touch & stylus creativity', 'Ultra-thin portable canvas'],
          compatibilityTags: ['usb-c', 'bluetooth-audio', isMac ? 'apple-ecosystem' : 'cross-platform'],
        },
        defaultInsights: {
          bestFitFor: ['Note-taking, digital illustration, and travel media', 'Second screen sidecar beside your primary laptop'],
          skipIf: ['You need full desktop IDE/engineering software natively', 'You expect a keyboard case inside the base price'],
          missingInBoxNotes: 'Pair with Bluetooth headphones or a compatible stylus for notes and travel edits.',
        },
      };
    case 'smartphone':
      return {
        specs: {
          ecosystem,
          ports: [isMac ? 'Lightning / USB-C' : 'USB-C'],
          wattage: 25,
          connectivity: ['5G', 'Wi-Fi', 'Bluetooth', 'NFC'],
          displaySize: '6.7"',
          highlights: ['Pro-grade multi-lens camera', 'All-day mobile flagship performance'],
          compatibilityTags: ['bluetooth-audio', isMac ? 'apple-ecosystem' : 'android-ecosystem'],
        },
        defaultInsights: {
          bestFitFor: ['Mobile creators, commuters, and ecosystem continuity', 'Buyers upgrading from a 3+ year old phone'],
          skipIf: ['You mainly need a dedicated large-screen productivity computer', 'You already upgraded within the last year'],
          missingInBoxNotes: 'Most flagship phones no longer include a high-wattage wall adapter in the box.',
        },
      };
    case 'wearable':
      return {
        specs: {
          ecosystem,
          ports: ['Magnetic Wireless Charging'],
          wattage: 5,
          connectivity: ['Bluetooth', 'GPS / Wi-Fi'],
          displaySize: '40mm-45mm',
          highlights: ['Health & workout telemetry', 'Wrist notifications & calls'],
          compatibilityTags: [isMac ? 'apple-ecosystem' : 'android-ecosystem', 'wearable'],
        },
        defaultInsights: {
          bestFitFor: ['Fitness tracking and quick glance notifications', 'Users already inside the matching phone ecosystem'],
          skipIf: isMac
            ? ['You use an Android phone (Apple Watch requires an iPhone)']
            : ['You use an iPhone (Galaxy Watch works best on Android)'],
          missingInBoxNotes: isMac ? 'Requires an iPhone for initial pairing and full features.' : 'Pairs natively with Android smartphones.',
        },
      };
    case 'tv':
      return {
        specs: {
          ecosystem: 'Smart TV / HDMI',
          ports: ['HDMI 2.1', 'Optical / eARC Audio', 'USB'],
          wattage: 160,
          connectivity: ['Wi-Fi', 'Bluetooth', 'Ethernet'],
          displaySize: '55"-65"',
          highlights: ['4K HDR cinema contrast', 'Low-latency gaming & smart streaming'],
          compatibilityTags: ['hdmi', 'home-cinema', 'bluetooth-audio'],
        },
        defaultInsights: {
          bestFitFor: ['Living room movie nights and console/PC big-screen gaming', 'Bright or dark-room 4K HDR viewing'],
          skipIf: ['You need a compact desktop monitor under 32 inches', 'Your wall/stand cannot support a 55-65 inch panel'],
          missingInBoxNotes: 'Pair with HDMI 2.1 cables or wireless headphones for late-night viewing.',
        },
      };
    case 'accessory':
      return {
        specs: {
          ecosystem,
          ports: ['USB-C / Thunderbolt / Bluetooth'],
          wattage: /\b100w|140w|gan\b/i.test(name) ? 100 : /\bdock|hub\b/i.test(name) ? 85 : 15,
          connectivity: ['USB-C', 'Plug-and-Play', 'Cross-Platform'],
          displaySize: 'Accessory / Compact',
          highlights: ['Setup ergonomics & workflow upgrade', 'Multi-device desk compatibility'],
          compatibilityTags: ['usb-c', 'desk-upgrade', 'cross-platform'],
        },
        defaultInsights: {
          bestFitFor: ['Completing a multi-device laptop or creator desk setup', 'Eliminating cable clutter and port bottlenecks'],
          skipIf: ['Your primary device already satisfies this exact port or accessory need'],
          missingInBoxNotes: 'Works smoothly alongside MacBook, Windows USB-C laptops, and mobile ecosystems.',
        },
      };
    default:
      return {
        specs: {
          ecosystem,
          ports: ['USB-C / Standard'],
          wattage: 0,
          connectivity: ['Universal'],
          displaySize: 'Standard',
          highlights: ['Curated AxonCart hardware'],
          compatibilityTags: ['universal'],
        },
        defaultInsights: {
          bestFitFor: ['Everyday tech setups looking for reliable build quality'],
          skipIf: ['You require highly specialized enterprise-only hardware'],
          missingInBoxNotes: 'Verify compatibility with your existing cables and devices in Gear Locker.',
        },
      };
  }
}

function deriveDeviceIntelligence(product) {
  const deviceRole = inferDeviceRole(product);
  const ecosystem = product?.specs?.ecosystem || inferEcosystem(product);
  const derived = deriveRoleSpecsAndInsights(product, deviceRole, ecosystem);

  const specs = {
    ecosystem,
    ports: product?.specs?.ports?.length ? product.specs.ports : derived.specs.ports,
    wattage: typeof product?.specs?.wattage === 'number' ? product.specs.wattage : derived.specs.wattage,
    connectivity: product?.specs?.connectivity?.length ? product.specs.connectivity : derived.specs.connectivity,
    displaySize: product?.specs?.displaySize || derived.specs.displaySize,
    highlights: product?.specs?.highlights?.length ? product.specs.highlights : derived.specs.highlights,
    compatibilityTags: product?.specs?.compatibilityTags?.length ? product.specs.compatibilityTags : derived.specs.compatibilityTags,
  };

  const existingInsights = product?.aiInsights || {};
  const aiInsights = {
    bestFitFor: existingInsights.bestFitFor?.length ? existingInsights.bestFitFor : derived.defaultInsights.bestFitFor,
    skipIf: existingInsights.skipIf?.length ? existingInsights.skipIf : derived.defaultInsights.skipIf,
    missingInBoxNotes: existingInsights.missingInBoxNotes || derived.defaultInsights.missingInBoxNotes,
    updatedAt: existingInsights.updatedAt || null,
  };

  return { deviceRole, specs, aiInsights };
}

function applyDerivedIntelligence(product) {
  if (!product) return product;
  const plain = typeof product.toObject === 'function' ? product.toObject() : { ...product };
  const derived = deriveDeviceIntelligence(plain);
  return {
    ...plain,
    id: plain.id || (plain._id ? String(plain._id) : undefined),
    deviceRole: derived.deviceRole,
    specs: derived.specs,
    aiInsights: derived.aiInsights,
  };
}

function checkDeterministicCompatibility(items = [], ownedGear = []) {
  const warnings = [];
  const duplicates = [];
  const allEntries = [
    ...items.map(item => ({ ...applyDerivedIntelligence(item), source: 'cart' })),
    ...ownedGear.map(gear => ({
      name: gear.label || gear.name,
      deviceRole: gear.deviceRole || inferDeviceRole({ name: gear.label || gear.name, category: gear.category }),
      brand: gear.brand || '',
      specs: { ecosystem: gear.ecosystem || inferEcosystem({ name: gear.label || gear.name, brand: gear.brand }) },
      source: 'locker',
    })),
  ];

  const roleCounts = new Map();
  for (const entry of allEntries) {
    const role = entry.deviceRole || 'other';
    if (role === 'accessory' || role === 'other') continue;
    const list = roleCounts.get(role) || [];
    list.push(entry);
    roleCounts.set(role, list);
  }

  for (const [role, entries] of roleCounts.entries()) {
    if (entries.length > 1) {
      const names = entries.map(e => `${e.name} (${e.source === 'locker' ? 'Owned' : 'In Cart'})`).join(' + ');
      duplicates.push(`Multiple ${role} devices detected: ${names}`);
    }
  }

  const hasAppleWatch = allEntries.some(e => e.deviceRole === 'wearable' && /apple watch/i.test(e.name || ''));
  const hasAndroidPhone = allEntries.some(e => e.deviceRole === 'smartphone' && /samsung|galaxy|pixel|android/i.test(e.name || ''));
  const hasIphone = allEntries.some(e => e.deviceRole === 'smartphone' && /iphone/i.test(e.name || ''));

  if (hasAppleWatch && hasAndroidPhone && !hasIphone) {
    warnings.push('Apple Watch requires a paired iPhone and is not compatible with Android phones.');
  }

  const hasGalaxyWatch = allEntries.some(e => e.deviceRole === 'wearable' && /galaxy watch/i.test(e.name || ''));
  if (hasGalaxyWatch && hasIphone && !hasAndroidPhone) {
    warnings.push('Samsung Galaxy Watch models have limited or unsupported pairing with iOS/iPhone.');
  }

  const hasDesktop = allEntries.some(e => e.deviceRole === 'desktop');
  const hasTvOrDisplay = allEntries.some(e => e.deviceRole === 'tv');
  if (hasDesktop && !hasTvOrDisplay) {
    warnings.push('Desktop PC detected without a TV or external monitor in your cart or Gear Locker.');
  }

  const hasCamera = allEntries.some(e => e.deviceRole === 'camera');
  const hasCompute = allEntries.some(e => ['laptop', 'desktop', 'tablet'].includes(e.deviceRole));
  if (hasCamera && !hasCompute) {
    warnings.push('Camera detected without a laptop, desktop, or tablet in your setup for editing & backups.');
  }

  const cartRoles = new Set(items.map(i => inferDeviceRole(i)));
  const ownedRoles = new Set(allEntries.filter(e => e.source === 'locker').map(e => e.deviceRole));
  const suggestedRoles = [];
  if ((cartRoles.has('laptop') || ownedRoles.has('laptop')) && !cartRoles.has('audio') && !ownedRoles.has('audio')) {
    suggestedRoles.push('audio');
  }
  if (cartRoles.has('camera') && !cartRoles.has('laptop') && !ownedRoles.has('laptop')) {
    suggestedRoles.push('laptop');
  }
  if (!suggestedRoles.length && cartRoles.size === 1) {
    suggestedRoles.push(cartRoles.has('audio') ? 'laptop' : 'audio');
  }

  return {
    compatible: warnings.length === 0,
    duplicates,
    warnings,
    suggestedRoles,
  };
}

function evaluateSetupConnections(selectedItems = [], ownedGear = []) {
  const nodes = [];
  const edges = [];
  const criticIssues = [];

  const computeNodes = [];
  const normalizedSelected = selectedItems.map(item => ({
    ...applyDerivedIntelligence(item),
    id: String(item._id || item.id),
    source: 'loadout',
  }));
  const normalizedOwned = ownedGear.map((g, idx) => ({
    id: `owned-${g._id || idx}`,
    name: g.label || g.name,
    deviceRole: g.deviceRole || inferDeviceRole({ name: g.label || g.name, category: g.category }),
    price: 0,
    specs: {
      ecosystem: g.ecosystem || inferEcosystem({ name: g.label || g.name, brand: g.brand }),
      wattage: g.deviceRole === 'laptop' ? 65 : 0,
    },
    source: 'locker',
  }));

  const allNodes = [...normalizedOwned, ...normalizedSelected];
  allNodes.forEach(entry => {
    nodes.push({
      id: entry.id,
      label: entry.name,
      role: entry.deviceRole,
      source: entry.source,
      price: entry.price || 0,
      ecosystem: entry.specs?.ecosystem || 'Universal',
    });
    if (['laptop', 'desktop', 'tablet', 'smartphone'].includes(entry.deviceRole)) {
      computeNodes.push(entry);
    }
  });

  const primaryHubOrCompute =
    allNodes.find(n => /\b(dock|hub)\b/i.test(n.name)) ||
    computeNodes.find(n => ['laptop', 'desktop'].includes(n.deviceRole)) ||
    computeNodes[0] ||
    allNodes[0];

  if (primaryHubOrCompute) {
    for (const node of allNodes) {
      if (node.id === primaryHubOrCompute.id) continue;
      const lower = String(node.name || '').toLowerCase();
      let linkLabel = 'USB-C / Universal';
      let status = 'verified';

      if (node.deviceRole === 'audio') {
        linkLabel = 'Bluetooth 5.3 Multipoint';
      } else if (/\b(charger|gan|adapter|cable)\b/i.test(lower)) {
        const watts = node.specs?.wattage || 100;
        linkLabel = `${watts}W USB-C PD Power`;
      } else if (node.deviceRole === 'tv' || /\bmonitor\b/i.test(lower)) {
        linkLabel = 'USB-C Alt Mode / HDMI';
      } else if (/\b(mouse|keyboard)\b/i.test(lower)) {
        linkLabel = 'Bluetooth / USB-C Wireless';
      } else if (/\b(webcam|mic|microphone|ssd)\b/i.test(lower)) {
        linkLabel = 'High-Speed USB-C Data';
      } else if (node.deviceRole === 'camera') {
        linkLabel = 'USB-C / SD Workflow';
      }

      edges.push({
        fromId: primaryHubOrCompute.id,
        fromLabel: primaryHubOrCompute.name,
        toId: node.id,
        toLabel: node.name,
        linkLabel,
        status,
      });
    }
  }

  const hasMacOrUltrabook = allNodes.some(n => /\b(macbook|xps 13|gram)\b/i.test(n.name));
  const hasPeripherals = allNodes.filter(n => n.deviceRole === 'accessory' && !/\bcharger|cable\b/i.test(n.name)).length >= 2;
  const hasDock = allNodes.some(n => /\b(dock|hub)\b/i.test(n.name));
  if (hasMacOrUltrabook && hasPeripherals && !hasDock) {
    criticIssues.push('Multiple wired/desk peripherals detected alongside a thin laptop—consider a Thunderbolt/USB-C hub for single-cable docking.');
  }

  const hasDesktop = allNodes.some(n => n.deviceRole === 'desktop');
  const hasDisplay = allNodes.some(n => n.deviceRole === 'tv' || /\bmonitor\b/i.test(n.name));
  if (hasDesktop && !hasDisplay) {
    criticIssues.push('Desktop tower selected without a dedicated monitor or display.');
  }

  return { nodes, edges, criticIssues };
}

module.exports = {
  DEVICE_ROLES,
  inferDeviceRole,
  inferEcosystem,
  deriveDeviceIntelligence,
  applyDerivedIntelligence,
  checkDeterministicCompatibility,
  evaluateSetupConnections,
};
