// ── File Enrich (injected after main script) ──
// This overrides any prior openFileEnrich stub
window.openFileEnrich = function(id) {
  var contact = S.contacts.find(function(x){ return x.id === id; });
  if (!contact) return;
  S.enrichTarget = contact;

  showModal(
    '<div class="modal" onclick="event.stopPropagation()">'
    + '<div class="mhd"><h2>&#128196; Enrich from File</h2>'
    + '<div class="sub">Upload a PDF, image or document to update ' + h(contact.name || contact.company || '') + '\'s profile</div>'
    + '<button class="ibt" onclick="closeModal()" style="font-size:18px">&#215;</button></div>'
    + '<div class="mbody">'
    + '<div style="background:var(--bg2);border:1px solid var(--border);border-radius:var(--r);padding:10px 12px;margin-bottom:14px;font-size:12px">'
    + '<strong>' + h(contact.name || '') + '</strong>'
    + (contact.company ? ' &bull; ' + h(contact.company) : '')
    + (contact.title ? ' &bull; ' + h(contact.title) : '')
    + '</div>'
    + '<div class="drop-zone" id="fe-drop" onclick="document.getElementById(\'fe-input\').click()" ondragover="event.preventDefault();this.classList.add(\'drag\')" ondragleave="this.classList.remove(\'drag\')" ondrop="handleFEDrop(event)">'
    + '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="color:var(--text3);margin-bottom:8px"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>'
    + '<h4>Drop file here or click to browse</h4>'
    + '<p>Business card, contract, email, meeting notes, company profile, PDF — anything relevant</p>'
    + '</div>'
    + '<input type="file" id="fe-input" accept=".pdf,image/*,.txt,.doc,.docx" style="display:none" onchange="handleFESelect(this)"/>'
    + '<div id="fe-preview"></div>'
    + '<div class="fg" style="margin-top:12px"><label class="fl">What should I focus on? (optional)</label>'
    + '<textarea class="fta" id="fe-ctx" style="min-height:65px" placeholder="Examples:&#10;• Focus on their product portfolio and pricing&#10;• Extract company background and key team members&#10;• This is their pitch deck, get funding stage and business model&#10;• Business card — get contact details and title&#10;• Extract all action items and follow-ups from this meeting note"></textarea></div>'
    + '<button class="btn btn-primary" id="fe-btn" style="display:none" onclick="runFileEnrich()">&#128196; Process &amp; Enrich</button>'
    + '</div></div>'
  );
};

window.handleFEDrop = function(e) {
  e.preventDefault();
  var dz = document.getElementById('fe-drop');
  if (dz) dz.classList.remove('drag');
  var file = e.dataTransfer.files[0];
  if (file) setFEFile(file);
};

window.handleFESelect = function(input) {
  var file = input.files[0];
  if (file) setFEFile(file);
};

window.setFEFile = function(file) {
  if (file.size > 4 * 1024 * 1024) { toast('File too large. Max 4MB.'); return; }
  S.pendingEnrichFile = file;
  var prev = document.getElementById('fe-preview');
  if (prev) prev.innerHTML = '<div class="file-preview"><span style="font-size:16px">' + (file.type === 'application/pdf' ? '&#128196;' : '&#128247;') + '</span><span class="fn">' + h(file.name) + '</span><span class="fs2">' + Math.round(file.size / 1024) + 'KB</span></div>';
  var btn = document.getElementById('fe-btn');
  if (btn) btn.style.display = 'inline-flex';
};

window.runFileEnrich = async function() {
  var contact = S.enrichTarget;
  if (!contact || !S.pendingEnrichFile) return;
  var ctx = (document.getElementById('fe-ctx') || {}).value || '';
  var btn = document.getElementById('fe-btn');
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin spin-d"></span> Processing...'; }

  var fullContact={name:contact.name,title:contact.title,company:contact.company,region:contact.region,sector:contact.sector,companyType:contact.companyType,description:contact.description,offers:contact.offers,needs:contact.needs,wechat:contact.wechat,whatsapp:contact.whatsapp,email:contact.email,phone:contact.phone,linkedin:contact.linkedin,budget:contact.budget,scale:contact.scale,intent:contact.intent,relationship:contact.relationship,marketInterest:contact.marketInterest};
  var sys='You are enriching a business contact profile from an uploaded document. You have existing data — BUILD ON it, do not repeat or contradict what is already known.\n\nEXISTING CONTACT DATA:\n'+JSON.stringify(fullContact)+'\n\nINSTRUCTIONS:\n- Only return fields where the document adds NEW information\n- description: LANGUAGE RULE: Chinese contact (region=china) or Chinese text → write in Chinese (中文). Write ONE comprehensive paragraph combining existing knowledge + new findings. Include: role, business model, products, what they want, key numbers, deals, pain points, partnerships. Do not omit important details.\n- offers/needs: ADD new items, do not replace existing\n- If document confirms existing info, skip that field\n\nReturn ONLY valid JSON:\n{"enriched":{"title":"","company":"","website":"","linkedin":"","email":"","phone":"","wechat":"","whatsapp":"","companyType":"","sector":"","scale":"","budget":"","offers":["new only"],"needs":["new only"],"description":"full combined paragraph","intent":"","relationship":"","language":"","marketInterest":["new only"],"nextAction":"","notes":"key new facts not captured elsewhere"},"summary":"1-2 sentences: what was this document and what new info found"}';

  try {
    var reader = new FileReader();
    reader.onload = async function(e) {
      var base64 = e.target.result.split(',')[1];
      var mediaType = S.pendingEnrichFile.type;
      var content;
      if (mediaType === 'application/pdf') {
        content = [
          { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: base64 } },
          { type: 'text', text: sys + (ctx ? '\n\nFocus: ' + ctx : '') }
        ];
      } else {
        content = [
          { type: 'image', source: { type: 'base64', media_type: mediaType, data: base64 } },
          { type: 'text', text: sys + (ctx ? '\n\nFocus: ' + ctx : '') }
        ];
      }

      try {
        var r = await api('claude', 'POST', { max_tokens: 2000, messages: [{ role: 'user', content: content }] });
        if (r.error) throw new Error(r.error.message || JSON.stringify(r.error));
        var txt = (r.content || []).filter(function(b){ return b.type === 'text'; }).map(function(b){ return b.text; }).join('');
        txt = txt.replace(/```json|```/g, '').trim();
        var parsed;
        try { parsed = JSON.parse(txt); }
        catch(err) {
          var s = txt.indexOf('{'), en = txt.lastIndexOf('}');
          if (s !== -1 && en > s) parsed = JSON.parse(txt.slice(s, en + 1));
          else throw new Error('Could not parse response');
        }
        showFileEnrichResults(contact, parsed);
      } catch(err) {
        toast('Error: '+(err&&err.message?err.message:JSON.stringify(err)));
        if (btn) { btn.disabled = false; btn.innerHTML = '&#128196; Process &amp; Enrich'; }
      }
    };
    reader.onerror = function() { toast('Error reading file.'); };
    reader.readAsDataURL(S.pendingEnrichFile);
  } catch(e) {
    toast('Error: '+(e&&e.message?e.message:JSON.stringify(e)));
    if (btn) { btn.disabled = false; btn.innerHTML = '&#128196; Process &amp; Enrich'; }
  }
};

window.showFileEnrichResults = function(contact, parsed) {
  var enriched = parsed.enriched || {};

  var FIELD_DEFS = [
    { key: 'title',       label: 'Title / Role' },
    { key: 'company',     label: 'Company' },
    { key: 'website',     label: 'Website' },
    { key: 'linkedin',    label: 'LinkedIn' },
    { key: 'email',       label: 'Email' },
    { key: 'phone',       label: 'Phone' },
    { key: 'wechat',      label: 'WeChat' },
    { key: 'whatsapp',    label: 'WhatsApp' },
    { key: 'companyType', label: 'Company Type' },
    { key: 'sector',      label: 'Sector' },
    { key: 'scale',       label: 'Scale' },
    { key: 'budget',      label: 'Budget' },
    { key: 'intent',      label: 'Intent' },
    { key: 'relationship',label: 'Relationship' },
    { key: 'language',    label: 'Language' },
    { key: 'nextAction',  label: 'Next Action' },
    { key: 'description', label: 'Description' },
  ];

  var rows = FIELD_DEFS
    .filter(function(f) {
      return enriched[f.key] &&
        String(enriched[f.key]).trim() &&
        enriched[f.key] !== contact[f.key];
    })
    .map(function(f, i) {
      var isLong = f.key === 'description' || String(enriched[f.key]).length > 60;
      return '<div style="padding:9px 0;border-bottom:1px solid var(--border)">'
        + '<div style="display:flex;gap:10px;align-items:flex-start">'
        + '<input type="checkbox" id="ffe-' + i + '" data-key="' + f.key + '" checked style="margin-top:3px;width:13px;height:13px;cursor:pointer;flex-shrink:0"/>'
        + '<div style="flex:1;min-width:0">'
        + '<div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--text3);margin-bottom:3px">' + h(f.label) + '</div>'
        + (contact[f.key] ? '<div style="font-size:11px;color:var(--text3);text-decoration:line-through;margin-bottom:2px">' + h(String(contact[f.key]).slice(0, 80) + (String(contact[f.key]).length > 80 ? '...' : '')) + '</div>' : '')
        + '<div style="font-size:12px;font-weight:500;color:var(--text);' + (isLong ? 'line-height:1.55' : '') + '">' + h(enriched[f.key]) + '</div>'
        + '</div></div></div>';
    });

  // Array fields: offers, needs, marketInterest
  var arrayRows = ['offers', 'needs', 'marketInterest'].map(function(key, i) {
    var arr = Array.isArray(enriched[key]) ? enriched[key].filter(Boolean) : [];
    if (!arr.length) return '';
    var tagClass = key === 'offers' ? 'offer-tag' : key === 'needs' ? 'need-tag' : 'tag';
    var label = key === 'offers' ? 'Offers (add to existing)' : key === 'needs' ? 'Needs (add to existing)' : 'Market Interest (add)';
    return '<div style="padding:9px 0;border-bottom:1px solid var(--border)">'
      + '<div style="display:flex;gap:10px;align-items:flex-start">'
      + '<input type="checkbox" id="ffe-arr-' + i + '" data-key="' + key + '" data-arr="true" checked style="margin-top:3px;width:13px;height:13px;cursor:pointer;flex-shrink:0"/>'
      + '<div><div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--text3);margin-bottom:4px">' + h(label) + '</div>'
      + '<div>' + arr.map(function(v){ return '<span class="' + tagClass + '">' + h(v) + '</span>'; }).join('') + '</div>'
      + '</div></div></div>';
  }).filter(Boolean).join('');

  var notesHtml = enriched.notes
    ? '<div style="margin-top:12px;padding:10px 12px;background:var(--blue-bg);border:1px solid var(--blue-border);border-radius:var(--r);font-size:12px;color:var(--text2)"><strong>Additional context:</strong> ' + h(enriched.notes) + '</div>'
    : '';

  var hasChanges = rows.length > 0 || arrayRows;

  var content = hasChanges
    ? '<div style="font-size:12px;color:var(--text2);margin-bottom:4px">'
      + (parsed.summary ? '<strong>' + h(parsed.summary) + '</strong><br>' : '')
      + 'Found <strong>' + rows.length + '</strong> field update(s). Uncheck any to skip:</div>'
      + rows.join('') + arrayRows + notesHtml
      + '<div style="display:flex;gap:8px;margin-top:16px">'
      + '<button class="btn btn-primary" onclick="applyFileEnrichment()">Apply Selected</button>'
      + '<button class="btn" onclick="closeModal()">Cancel</button></div>'
    : '<div style="padding:14px;background:var(--bg2);border-radius:var(--r);font-size:12px;color:var(--text2)">'
      + (parsed.summary || 'No new fields found beyond what you already have.') + '</div>'
      + notesHtml
      + '<div style="margin-top:12px"><button class="btn" onclick="closeModal()">Close</button></div>';

  S.enrichData = enriched;
  S.enrichFields = FIELD_DEFS;

  showModal(
    '<div class="modal" onclick="event.stopPropagation()">'
    + '<div class="mhd"><h2>&#128196; File Enrichment Results</h2>'
    + (parsed.summary ? '<div class="sub">' + h(parsed.summary) + '</div>' : '')
    + '<button class="ibt" onclick="closeModal()" style="font-size:18px">&#215;</button></div>'
    + '<div class="mbody">' + content + '</div></div>'
  );
};

window.applyFileEnrichment = async function() {
  var contact = S.enrichTarget;
  if (!contact) return;
  var enriched = S.enrichData || {};

  // Apply scalar fields
  (S.enrichFields || []).forEach(function(f, i) {
    var cb = document.getElementById('ffe-' + i);
    if (cb && cb.checked && enriched[f.key]) {
      contact[f.key] = enriched[f.key];
    }
  });

  // Apply array fields
  ['offers', 'needs', 'marketInterest'].forEach(function(key, i) {
    var cb = document.getElementById('ffe-arr-' + i);
    if (cb && cb.checked) {
      var arr = Array.isArray(enriched[key]) ? enriched[key].filter(Boolean) : [];
      if (arr.length) {
        var existing = new Set(Array.isArray(contact[key]) ? contact[key] : []);
        arr.forEach(function(v){ existing.add(v); });
        contact[key] = Array.from(existing);
      }
    }
  });

  closeModal();
  renderApp();
  try {
    await api('contacts', 'POST', { action: 'upsert', contact: contact });
    showSaved();
    toast('Contact updated from file!');
  } catch(e) {
    toast('Save failed: ' + e.message);
  }
};
