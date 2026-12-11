/**
 * WORNPAGES — Application Logic & Interactivity
 * Features:
 *  - Scroll reveal & reading progress tracker
 *  - Dual view modes: Journey (continuous scroll) & Book Reader (page-by-page flip)
 *  - Tag & Mood filters + Bookmarked view
 *  - Favorite/Like storage in localStorage
 *  - Margin Notes per poem with persistent storage
 *  - Text-To-Speech read aloud (Web Speech API)
 *  - Canvas Card Generator: Export aesthetic poem cards as PNG
 *  - Stamp tool: Click to stamp vintage ink doodles anywhere
 *  - Share & Copy to clipboard with toast notifications
 */

document.addEventListener('DOMContentLoaded', () => {
  // --- DOM Elements ---
  const progressBar = document.querySelector('.reading-progress-bar');
  const poemPages = Array.from(document.querySelectorAll('.poem-page'));
  const filterPills = document.querySelectorAll('.filter-pill');
  const ambientToggleBtn = document.getElementById('ambientToggleBtn');
  const ambientPanel = document.getElementById('ambientPanel');
  const favoritesModal = document.getElementById('favoritesModal');
  const cardModal = document.getElementById('cardModal');
  const toast = document.getElementById('toastNotice');
  const stampActiveNotice = document.getElementById('stampActiveNotice');

  // View Mode Elements
  const btnJourneyMode = document.getElementById('btnJourneyMode');
  const btnBookMode = document.getElementById('btnBookMode');
  const poemsScrollContainer = document.getElementById('poemsScrollContainer');
  const bookModeWrapper = document.getElementById('bookModeWrapper');
  const bookViewport = document.getElementById('bookViewport');
  const bookPrevBtn = document.getElementById('bookPrevBtn');
  const bookNextBtn = document.getElementById('bookNextBtn');
  const bookPageIndicator = document.getElementById('bookPageIndicator');

  // State
  let currentViewMode = 'journey'; // 'journey' | 'book'
  let activeFilter = 'all'; // current mood filter, used by Surprise Me
  let currentBookIndex = 0;
  let isStampModeActive = false;
  let activeUtterance = null;
  let activeSpeechBtn = null;

  // LocalStorage keys
  const STORAGE_FAVORITES = 'wornpages_favs_v1';
  const STORAGE_NOTES = 'wornpages_notes_v1';

  let favorites = JSON.parse(localStorage.getItem(STORAGE_FAVORITES) || '[]');
  let marginNotes = JSON.parse(localStorage.getItem(STORAGE_NOTES) || '{}');

  // --- 1. Reading Progress & Scroll Reveal ---
  function updateProgress() {
    const scrollTop = window.scrollY;
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    const progress = docHeight > 0 ? (scrollTop / docHeight) * 100 : 0;
    if (progressBar) {
      progressBar.style.width = `${progress}%`;
    }
  }
  window.addEventListener('scroll', updateProgress, { passive: true });

  // Intersection Observer for graceful scroll in
  const poemObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const card = entry.target.querySelector('.poem-card');
        if (card) card.classList.add('visible');
      }
    });
  }, { threshold: 0.15 });

  poemPages.forEach(page => poemObserver.observe(page));

  // --- 2. Ambient Audio Drawer & Controls ---
  if (ambientToggleBtn && ambientPanel) {
    ambientToggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      ambientPanel.classList.toggle('open');
      const isPlaying = window.AmbientAudio.toggle();
      ambientToggleBtn.classList.toggle('active', isPlaying);
      ambientToggleBtn.innerHTML = isPlaying
        ? '<span>🎵</span> <span class="btn-label">Soundscape: ON</span>'
        : '<span>🎧</span> <span class="btn-label">Ambient Sound</span>';
      showToast(isPlaying ? 'Ambient sound started — it follows the poem you read' : 'Ambient sound paused');
    });

    document.addEventListener('click', (e) => {
      if (!ambientPanel.contains(e.target) && e.target !== ambientToggleBtn) {
        ambientPanel.classList.remove('open');
      }
    });

    // Individual Track On/Off Checkboxes
    document.querySelectorAll('.sound-track-toggle').forEach(checkbox => {
      checkbox.addEventListener('change', (e) => {
        const channel = e.target.dataset.channel;
        window.AmbientAudio.toggleChannel(channel, e.target.checked);
        showToast(`${channel.charAt(0).toUpperCase() + channel.slice(1)} ${e.target.checked ? 'unmuted' : 'muted'}`);
      });
    });

    // Audio Sliders
    const rainSlider = document.getElementById('rainVol');
    const vinylSlider = document.getElementById('vinylVol');
    const toneSlider = document.getElementById('toneVol');
    const masterSlider = document.getElementById('masterVol');

    if (rainSlider) rainSlider.addEventListener('input', (e) => window.AmbientAudio.setVolume('rain', e.target.value));
    if (vinylSlider) vinylSlider.addEventListener('input', (e) => window.AmbientAudio.setVolume('vinyl', e.target.value));
    if (toneSlider) toneSlider.addEventListener('input', (e) => window.AmbientAudio.setVolume('tone', e.target.value));
    if (masterSlider) masterSlider.addEventListener('input', (e) => window.AmbientAudio.setVolume('master', e.target.value));
  }

  // --- 2b. The ambience follows the poem on screen ---
  let activeMoodId = 'default';

  function applyMood(tag) {
    const next = tag || 'default';
    if (next === activeMoodId) return;
    activeMoodId = next;

    // The whole page takes the colour of this poem (see body[data-mood] in the CSS)
    document.body.dataset.mood = next;

    syncThemeColor();

    if (window.AmbientAudio && typeof window.AmbientAudio.setMood === 'function') {
      window.AmbientAudio.setMood(next);
    }

    const label = document.getElementById('ambientMoodLabel');
    if (label && window.AmbientAudio) label.textContent = window.AmbientAudio.getMoodLabel(next);
  }

  // The phone browser bar follows the page colour
  function syncThemeColor() {
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (!themeMeta) return;
    const accent = getComputedStyle(document.body).getPropertyValue('--mood-accent').trim();
    if (accent) themeMeta.setAttribute('content', accent);
  }

  // Show the cover mood before any poem is on screen
  document.body.dataset.mood = 'default';
  syncThemeColor();
  const initialMoodLabel = document.getElementById('ambientMoodLabel');
  if (initialMoodLabel && window.AmbientAudio) {
    initialMoodLabel.textContent = window.AmbientAudio.getMoodLabel('default');
  }

  // The poem that crosses the middle of the screen owns the sound
  function poemMoodFromScroll() {
    if (currentViewMode !== 'journey') return;
    const middle = window.innerHeight / 2;
    const current = poemPages.find(page => {
      if (page.style.display === 'none') return false;
      const rect = page.getBoundingClientRect();
      return rect.top <= middle && rect.bottom >= middle;
    });
    applyMood(current ? current.dataset.tag : 'default');
  }

  let moodScrollTimer = null;
  function queueMoodFromScroll() {
    if (moodScrollTimer) return;
    moodScrollTimer = setTimeout(() => {
      moodScrollTimer = null;
      poemMoodFromScroll();
    }, 120);
  }

  window.addEventListener('scroll', queueMoodFromScroll, { passive: true });
  window.addEventListener('resize', queueMoodFromScroll);
  poemMoodFromScroll();

  // --- 3. Tag & Mood Filtering ---
  filterPills.forEach(pill => {
    pill.addEventListener('click', () => {
      filterPills.forEach(p => p.classList.remove('active'));
      pill.classList.add('active');

      const filter = pill.dataset.filter;
      if (filter !== 'fav') activeFilter = filter;
      if (filter !== 'all' && filter !== 'fav') applyMood(filter);
      if (filter === 'fav') {
        openFavoritesDrawer();
        return;
      }

      if (currentViewMode === 'book') {
        // Find index of first matching poem
        const targetIndex = poemPages.findIndex(p => filter === 'all' || p.dataset.tag === filter);
        if (targetIndex !== -1) {
          currentBookIndex = targetIndex;
          renderBookPage();
        }
      } else {
        if (filter === 'all') {
          poemPages.forEach(p => p.style.display = 'flex');
        } else {
          poemPages.forEach(p => {
            const match = p.dataset.tag === filter;
            p.style.display = match ? 'flex' : 'none';
          });
          const firstMatch = poemPages.find(p => p.dataset.tag === filter);
          if (firstMatch) {
            firstMatch.scrollIntoView({ behavior: 'smooth' });
          }
        }
      }
    });
  });

  // --- 4. Dual View Modes: Journey vs Book ---
  function setViewMode(mode) {
    currentViewMode = mode;
    if (mode === 'book') {
      btnBookMode.classList.add('active');
      btnJourneyMode.classList.remove('active');
      document.body.classList.add('book-mode');
      poemsScrollContainer.style.display = 'none';
      bookModeWrapper.classList.add('active');
      const hashId = (location.hash.match(/^#book\/(.+)$/) || [])[1];
      const hashIndex = hashId ? poemPages.findIndex(p => p.id === hashId) : -1;
      if (hashIndex !== -1) currentBookIndex = hashIndex;
      renderBookPage();
      // The reader comes into view, not the cover. Wait one tick so the new
      // layout is ready, then jump straight to it.
      setTimeout(() => {
        const top = bookModeWrapper.getBoundingClientRect().top + window.scrollY - 90;
        window.scrollTo({ top, behavior: 'instant' });
      }, 60);
    } else {
      btnJourneyMode.classList.add('active');
      btnBookMode.classList.remove('active');
      document.body.classList.remove('book-mode');
      bookModeWrapper.classList.remove('active');
      // Drop the hidden book page so the journey keeps one copy of each poem
      if (bookViewport) bookViewport.innerHTML = '';
      poemsScrollContainer.style.display = 'block';
      if (location.hash.startsWith('#book/')) {
        history.replaceState(null, '', location.pathname + location.search);
      }
      // Restore card visibility
      poemPages.forEach(p => {
        p.style.display = 'flex';
        const card = p.querySelector('.poem-card');
        if (card) card.classList.add('visible');
      });
      // The page colour and sound go back to the poem on screen
      poemMoodFromScroll();
      // Start the journey at the top of the collection
      setTimeout(() => {
        const bar = document.querySelector('.view-mode-bar');
        if (bar) {
          const top = bar.getBoundingClientRect().top + window.scrollY - 90;
          window.scrollTo({ top, behavior: 'instant' });
        }
      }, 60);
    }
  }

  if (btnJourneyMode && btnBookMode) {
    btnJourneyMode.addEventListener('click', () => setViewMode('journey'));
    btnBookMode.addEventListener('click', () => setViewMode('book'));
  }

  // direction: 1 = next page (turns from the right), -1 = previous page, 0 = no turn
  function renderBookPage(direction = 0) {
    if (!bookViewport) return;
    window.AmbientAudio.playPageTurnSound();

    const poemToClone = poemPages[currentBookIndex];
    if (!poemToClone) return;

    // The air changes with the page, never with the scroll
    applyMood(poemToClone.dataset.tag);

    bookViewport.innerHTML = '';
    const clone = poemToClone.cloneNode(true);
    // A clone must not copy ids: duplicate ids break anchors and screen readers
    clone.removeAttribute('id');
    clone.dataset.poemId = poemToClone.id;
    clone.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
    clone.style.display = 'flex';

    const card = clone.querySelector('.poem-card');
    if (card) {
      card.classList.add('visible');
      card.style.margin = '0 auto';
    }

    // Attach interactive buttons inside clone
    bindPoemActions(clone, poemToClone.id);
    renderMarginNotesUI(clone, poemToClone.id);

    bookViewport.appendChild(clone);

    // Swing the new page in like paper, but only when the reader turns a page
    bookViewport.classList.remove('flip-next', 'flip-prev');
    if (direction !== 0) {
      void bookViewport.offsetWidth; // let the browser restart the animation
      bookViewport.classList.add(direction > 0 ? 'flip-next' : 'flip-prev');
    }

    // Update buttons & counter
    if (bookPrevBtn) bookPrevBtn.disabled = currentBookIndex === 0;
    if (bookNextBtn) bookNextBtn.disabled = currentBookIndex === poemPages.length - 1;
    if (bookPageIndicator) {
      bookPageIndicator.textContent = `Page ${currentBookIndex + 1} of ${poemPages.length}`;
    }

    // Keep the address bar shareable for this poem page
    history.replaceState(null, '', `#book/${poemToClone.id}`);
  }

  if (bookPrevBtn) {
    bookPrevBtn.addEventListener('click', () => {
      if (currentBookIndex > 0) {
        currentBookIndex--;
        renderBookPage(-1);
      }
    });
  }

  if (bookNextBtn) {
    bookNextBtn.addEventListener('click', () => {
      if (currentBookIndex < poemPages.length - 1) {
        currentBookIndex++;
        renderBookPage(1);
      }
    });
  }

  // Keyboard navigation for Book mode
  window.addEventListener('keydown', (e) => {
    if (currentViewMode === 'book') {
      if (e.key === 'ArrowLeft' && currentBookIndex > 0) {
        currentBookIndex--;
        renderBookPage(-1);
      } else if (e.key === 'ArrowRight' && currentBookIndex < poemPages.length - 1) {
        currentBookIndex++;
        renderBookPage(1);
      }
    }
  });

  // --- 5. Interactive Poem Actions: Favorite, Speak, Copy, Card ---
  function bindPoemActions(container, poemId) {
    // Like button
    const favBtn = container.querySelector('.tool-fav-btn');
    if (favBtn) {
      const isLiked = favorites.includes(poemId);
      favBtn.classList.toggle('liked', isLiked);
      favBtn.setAttribute('aria-label', isLiked ? 'Remove from favorites' : 'Add to favorites');
      favBtn.onclick = () => toggleFavorite(poemId, favBtn);
    }

    // Read Aloud Speech button
    const speechBtn = container.querySelector('.tool-speech-btn');
    if (speechBtn) {
      speechBtn.onclick = () => toggleSpeech(container, speechBtn);
    }

    // Copy Poem button
    const copyBtn = container.querySelector('.tool-copy-btn');
    if (copyBtn) {
      copyBtn.onclick = () => copyPoemText(container);
    }

    // Export Card button
    const cardBtn = container.querySelector('.tool-card-btn');
    if (cardBtn) {
      cardBtn.onclick = () => openCardGenerator(container);
    }
  }

  // Bind all scroll view cards initially
  poemPages.forEach(page => {
    bindPoemActions(page, page.id);
    renderMarginNotesUI(page, page.id);
  });

  // Toggle Favorite
  function toggleFavorite(poemId, buttonEl) {
    const idx = favorites.indexOf(poemId);
    if (idx === -1) {
      favorites.push(poemId);
      showToast('Saved to your bookmarked collection ♡');
    } else {
      favorites.splice(idx, 1);
      showToast('Removed from bookmarks');
    }
    localStorage.setItem(STORAGE_FAVORITES, JSON.stringify(favorites));

    // Synchronize buttons across DOM
    const isLiked = favorites.includes(poemId);
    document.querySelectorAll(`.poem-page#${poemId} .tool-fav-btn, #bookViewport .poem-page[data-poem-id="${poemId}"] .tool-fav-btn`).forEach(btn => {
      btn.classList.toggle('liked', isLiked);
      btn.setAttribute('aria-label', isLiked ? 'Remove from favorites' : 'Add to favorites');
    });

    updateFavCountBadge();
  }

  function updateFavCountBadge() {
    const badge = document.getElementById('favCountBadge');
    if (badge) {
      badge.textContent = favorites.length;
    }
  }
  updateFavCountBadge();

  // Read Aloud with Web Speech API
  function toggleSpeech(container, btn) {
    if (!('speechSynthesis' in window)) {
      showToast('Text-to-speech not supported in this browser');
      return;
    }

    if (window.speechSynthesis.speaking) {
      window.speechSynthesis.cancel();
      if (activeSpeechBtn) activeSpeechBtn.classList.remove('speaking');
      if (activeSpeechBtn === btn) {
        activeSpeechBtn = null;
        showToast('Voice paused');
        return;
      }
    }

    const title = container.querySelector('.poem-title')?.textContent || '';
    const stanzas = Array.from(container.querySelectorAll('.stanza')).map(s => s.innerText).join('. ');
    const fullText = `${title}. ${stanzas}. By wornpages.`;

    const utterance = new SpeechSynthesisUtterance(fullText);
    utterance.rate = 0.88;
    utterance.pitch = 0.95;

    // Pick gentle voice if available
    const voices = window.speechSynthesis.getVoices();
    const englishVoice = voices.find(v => v.lang.startsWith('en') && (v.name.includes('Natural') || v.name.includes('Samantha') || v.name.includes('Daniel') || v.name.includes('Google')));
    if (englishVoice) utterance.voice = englishVoice;

    btn.classList.add('speaking');
    activeSpeechBtn = btn;

    utterance.onend = () => {
      btn.classList.remove('speaking');
      activeSpeechBtn = null;
    };
    utterance.onerror = () => {
      btn.classList.remove('speaking');
      activeSpeechBtn = null;
    };

    window.speechSynthesis.speak(utterance);
    showToast('Reading aloud softly...');
  }

  // Copy Poem to Clipboard
  function copyPoemText(container) {
    const title = container.querySelector('.poem-title')?.innerText.trim() || 'Poem';
    const stanzas = Array.from(container.querySelectorAll('.stanza')).map(s => s.innerText.trim()).join('\n\n');
    const textToCopy = `"${title}"\n\n${stanzas}\n\n— wornpages ♡\nInstagram: https://www.instagram.com/wornp_ages/`;

    // Older browsers and denied clipboard permission get a plain text-box copy
    const fallbackCopy = () => {
      const box = document.createElement('textarea');
      box.value = textToCopy;
      box.setAttribute('readonly', '');
      box.style.cssText = 'position:fixed;top:-1000px;left:-1000px;opacity:0';
      document.body.appendChild(box);
      box.select();
      box.setSelectionRange(0, box.value.length);
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
      document.body.removeChild(box);
      showToast(ok ? `Copied "${title}" to clipboard!` : 'Could not copy text to clipboard');
    };

    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(textToCopy)
        .then(() => showToast(`Copied "${title}" to clipboard!`))
        .catch(fallbackCopy);
    } else {
      fallbackCopy();
    }
  }

  // --- 6. Margin Notes System ---
  function renderMarginNotesUI(container, poemId) {
    const notesWrap = container.querySelector('.margin-notes-container');
    if (!notesWrap) return;

    const listEl = notesWrap.querySelector('.margin-notes-list');
    const formEl = notesWrap.querySelector('.add-margin-note-form');
    const inputEl = formEl?.querySelector('input');

    const notes = marginNotes[poemId] || [];

    if (listEl) {
      listEl.innerHTML = '';
      notes.forEach((noteText, noteIndex) => {
        const item = document.createElement('div');
        item.className = 'margin-note-item';
        item.innerHTML = `
          <span>✏️ "${escapeHtml(noteText)}"</span>
          <button class="margin-note-delete" title="Delete note" data-index="${noteIndex}">✕</button>
        `;
        const delBtn = item.querySelector('.margin-note-delete');
        delBtn.onclick = () => {
          notes.splice(noteIndex, 1);
          marginNotes[poemId] = notes;
          // Do not keep an empty list behind
          if (notes.length === 0) delete marginNotes[poemId];
          localStorage.setItem(STORAGE_NOTES, JSON.stringify(marginNotes));
          renderMarginNotesUI(container, poemId);
          showToast('Margin note removed');
        };
        listEl.appendChild(item);
      });
    }

    if (formEl && inputEl) {
      formEl.onsubmit = (e) => {
        e.preventDefault();
        const text = inputEl.value.trim();
        if (!text) return;
        if (!marginNotes[poemId]) marginNotes[poemId] = [];
        marginNotes[poemId].push(text);
        localStorage.setItem(STORAGE_NOTES, JSON.stringify(marginNotes));
        inputEl.value = '';
        renderMarginNotesUI(container, poemId);
        showToast('Scribbled note in the margin 📝');
      };
    }
  }

  function escapeHtml(str) {
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // --- 7. Canvas Aesthetic Poem Card Exporter ---
  // One soft colour set per poem, so the card feels like the poem page
  const CARD_COLOURS = {
    default: { glow: '#f7e6d8', accent: '#b06a5a', ink: '#43342a' },
    love:    { glow: '#f7dfe1', accent: '#c07a86', ink: '#43302f' },
    math:    { glow: '#eae3f7', accent: '#8368b0', ink: '#372f47' },
    moon:    { glow: '#e4eaf9', accent: '#667fc0', ink: '#2e3752' },
    night:   { glow: '#e9e2f4', accent: '#6b5a94', ink: '#332c45' },
    railway: { glow: '#f2e7d8', accent: '#8a6f52', ink: '#3d3126' },
    drop:    { glow: '#e2eff7', accent: '#4c8aa8', ink: '#283c4a' },
    truth:   { glow: '#f6e6d5', accent: '#a1583a', ink: '#432e22' }
  };

  function openCardGenerator(container) {
    if (!cardModal) return;
    const title = container.querySelector('.poem-title')?.innerText.trim() || 'wornpages';
    const stanzas = Array.from(container.querySelectorAll('.stanza')).map(s => s.innerText.trim());

    drawCanvasCard(title, stanzas, container.dataset.tag);
    cardModal.dataset.title = title; // used for the download file name
    cardModal.classList.add('open');
    const closeBtn = cardModal.querySelector('.modal-close-btn');
    if (closeBtn) closeBtn.focus();
  }

  function drawCanvasCard(title, stanzas, tag) {
    const canvas = document.getElementById('poemCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    // 4:5 size, the shape Instagram and most phones like
    const W = 1080;
    const H = 1350;
    canvas.width = W;
    canvas.height = H;

    const mood = CARD_COLOURS[tag] || CARD_COLOURS.default;

    // Soft paper sky
    const sky = ctx.createLinearGradient(0, 0, W, H);
    sky.addColorStop(0, '#fffaf3');
    sky.addColorStop(0.55, mood.glow);
    sky.addColorStop(1, '#fdf3e6');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    const glow = ctx.createRadialGradient(W * 0.22, H * 0.1, 30, W * 0.22, H * 0.1, W * 0.95);
    glow.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
    glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // Paper grain
    for (let i = 0; i < 1500; i++) {
      ctx.fillStyle = `rgba(120, 90, 60, ${Math.random() * 0.05})`;
      ctx.fillRect(Math.random() * W, Math.random() * H, 2, 2);
    }

    // A few tiny stars in the sky
    ctx.fillStyle = mood.accent;
    for (let i = 0; i < 9; i++) {
      const sx = 40 + Math.random() * (W - 80);
      const sy = 30 + Math.random() * (H - 60);
      if (sx > 60 && sx < W - 60 && sy > 60 && sy < H - 60) continue;
      ctx.globalAlpha = 0.25 + Math.random() * 0.3;
      ctx.beginPath();
      ctx.arc(sx, sy, 3 + Math.random() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // The polaroid itself
    const px = 90, py = 80, pw = 900, ph = 1210;
    ctx.save();
    ctx.shadowColor = 'rgba(90, 60, 40, 0.22)';
    ctx.shadowBlur = 50;
    ctx.shadowOffsetY = 26;
    roundRect(ctx, px, py, pw, ph, 12);
    ctx.fillStyle = '#fffdf9';
    ctx.fill();
    ctx.restore();

    // Washi tape over the top edge
    ctx.save();
    ctx.translate(px + pw / 2, py - 6);
    ctx.rotate(-0.035);
    ctx.fillStyle = 'rgba(255, 232, 150, 0.8)';
    ctx.fillRect(-115, -26, 230, 52);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.fillRect(-115, -26, 230, 8);
    ctx.restore();

    // Photo area
    const ix = px + 46, iy = py + 46, iw = pw - 92, ih = 860;
    roundRect(ctx, ix, iy, iw, ih, 6);
    const photo = ctx.createLinearGradient(ix, iy, ix, iy + ih);
    photo.addColorStop(0, '#fffdf8');
    photo.addColorStop(1, mood.glow);
    ctx.fillStyle = photo;
    ctx.fill();
    ctx.strokeStyle = 'rgba(150, 115, 85, 0.18)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Ruled lines, like the site paper
    ctx.save();
    ctx.beginPath();
    roundRect(ctx, ix, iy, iw, ih, 6);
    ctx.clip();
    ctx.strokeStyle = 'rgba(120, 90, 60, 0.06)';
    ctx.lineWidth = 1.5;
    for (let ly = iy + 62; ly < iy + ih; ly += 62) {
      ctx.beginPath();
      ctx.moveTo(ix, ly);
      ctx.lineTo(ix + iw, ly);
      ctx.stroke();
    }
    ctx.restore();

    // Small heart at the top corner
    drawHeart(ctx, ix + iw - 78, iy + 82, 42, mood.accent, 0.55);

    // Little volume tag
    ctx.textAlign = 'left';
    ctx.fillStyle = mood.accent;
    ctx.font = '600 30px "Caveat", cursive';
    ctx.fillText('vol. 01', ix + 62, iy + 82);

    // Title, shrunk until it fits
    ctx.textAlign = 'center';
    ctx.fillStyle = mood.ink;
    let titleSize = 72;
    ctx.font = `700 ${titleSize}px "Dancing Script", cursive`;
    while (ctx.measureText(title).width > iw - 150 && titleSize > 40) {
      titleSize -= 2;
      ctx.font = `700 ${titleSize}px "Dancing Script", cursive`;
    }
    // As many stanzas as the page can hold
    const bodySize = 35;
    const lineH = 54;
    const maxWidth = iw - 160;
    const contentTop = iy + 110;
    const contentBottom = iy + ih - 96;
    const maxLines = Math.max(3, Math.floor((contentBottom - contentTop - 220) / lineH));

    ctx.font = `${bodySize}px "Patrick Hand", cursive`;
    const lines = fitStanzas(ctx, stanzas, maxWidth, maxLines);

    // Title, underline and poem sit together in the middle of the photo
    const blockHeight = 130 + lines.length * lineH;
    const startY = contentTop + Math.max(0, (contentBottom - contentTop - blockHeight) / 2);

    ctx.textAlign = 'center';
    ctx.fillStyle = mood.ink;
    ctx.font = `700 ${titleSize}px "Dancing Script", cursive`;
    ctx.fillText(title, ix + iw / 2, startY + 82);

    // Hand drawn underline
    const uy = startY + 112;
    const uw = Math.min(300, ctx.measureText(title).width * 0.85);
    ctx.strokeStyle = mood.accent;
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ix + iw / 2 - uw / 2, uy);
    ctx.quadraticCurveTo(ix + iw / 2, uy + 14, ix + iw / 2 + uw / 2, uy);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = mood.ink;
    ctx.font = `${bodySize}px "Patrick Hand", cursive`;
    let y = startY + 130 + lineH * 0.7;
    lines.forEach(line => {
      ctx.fillText(line, ix + 80, y);
      y += lineH;
    });

    // Cute divider at the foot of the photo
    ctx.textAlign = 'center';
    ctx.fillStyle = mood.accent;
    ctx.globalAlpha = 0.7;
    ctx.font = '34px "Caveat", cursive';
    ctx.fillText('· · ·  ♡  · · ·', ix + iw / 2, iy + ih - 46);
    ctx.globalAlpha = 1;

    // Polaroid caption
    ctx.textAlign = 'center';
    ctx.fillStyle = mood.accent;
    ctx.font = '600 54px "Caveat", cursive';
    ctx.fillText('a poem by wornpages ♡', px + pw / 2, iy + ih + 108);

    drawHeart(ctx, px + pw / 2 - 210, iy + ih + 96, 22, mood.accent, 0.7);

    ctx.fillStyle = 'rgba(94, 76, 58, 0.7)';
    ctx.font = '34px "Caveat", cursive';
    ctx.fillText('ig: @wornp_ages', px + pw / 2, iy + ih + 160);

    ctx.fillStyle = 'rgba(94, 76, 58, 0.45)';
    ctx.font = '26px "Patrick Hand", cursive';
    ctx.fillText(new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }), px + pw / 2, iy + ih + 204);
  }

  // Use the most stanzas that fit, and never more lines than the page can hold
  function fitStanzas(ctx, stanzas, maxWidth, maxLines) {
    for (let count = stanzas.length; count >= 2; count--) {
      const lines = wrapText(ctx, stanzas.slice(0, count).join('\n\n'), maxWidth);
      if (lines.length <= maxLines) return lines;
    }
    const first = wrapText(ctx, stanzas[0] || '', maxWidth);
    return first.slice(0, maxLines);
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawHeart(ctx, x, y, size, colour, alpha = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 100, size / 100);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(0, 32);
    ctx.bezierCurveTo(-58, -8, -30, -58, 0, -25);
    ctx.bezierCurveTo(30, -58, 58, -8, 0, 32);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function wrapText(ctx, text, maxWidth) {
    const paragraphs = text.split('\n');
    const allLines = [];

    paragraphs.forEach(p => {
      if (p.trim() === '') {
        allLines.push('');
        return;
      }
      const words = p.split(' ');
      let currentLine = words[0];

      for (let i = 1; i < words.length; i++) {
        const word = words[i];
        const width = ctx.measureText(currentLine + ' ' + word).width;
        if (width < maxWidth) {
          currentLine += ' ' + word;
        } else {
          allLines.push(currentLine);
          currentLine = word;
        }
      }
      allLines.push(currentLine);
    });

    return allLines;
  }

  // Download Card button
  const downloadCardBtn = document.getElementById('downloadCardBtn');
  if (downloadCardBtn) {
    downloadCardBtn.addEventListener('click', () => {
      const canvas = document.getElementById('poemCanvas');
      if (!canvas) return;
      const link = document.createElement('a');
      const slug = (cardModal?.dataset.title || 'poem')
        .trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      link.download = `wornpages-${slug || 'poem'}-card.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      showToast('Poem card downloaded as image! 🖼️');
    });
  }

  // --- 8. Favorites Drawer Modal ---
  const favoritesBtn = document.getElementById('favoritesBtn');
  if (favoritesBtn) {
    favoritesBtn.addEventListener('click', openFavoritesDrawer);
  }

  function openFavoritesDrawer() {
    if (!favoritesModal) return;
    const listEl = document.getElementById('favoritesList');
    if (!listEl) return;

    listEl.innerHTML = '';
    if (favorites.length === 0) {
      listEl.innerHTML = '<p style="font-family: Caveat, cursive; font-size: 20px; text-align: center; color: var(--faded-ink); padding: 30px;">No bookmarked poems yet.<br>Click the ♡ icon on any poem to save it here.</p>';
    } else {
      favorites.forEach(poemId => {
        const poemEl = document.getElementById(poemId);
        if (!poemEl) return;
        const title = poemEl.querySelector('.poem-title')?.innerText || poemId;
        const tag = poemEl.querySelector('.poem-tag')?.innerText || '';

        const item = document.createElement('div');
        item.style.cssText = 'padding: 12px 16px; margin-bottom: 10px; background: rgba(255,255,255,0.7); border: 1px dashed var(--warm-tan); border-radius: 4px; display: flex; align-items: center; justify-content: space-between; cursor: pointer; transition: background 0.2s;';
        item.innerHTML = `
          <div>
            <strong style="font-family: 'Dancing Script', cursive; font-size: 24px; color: var(--ink);">${title}</strong>
            <span style="font-family: 'Caveat', cursive; font-size: 13px; margin-left: 10px; color: var(--faded-ink);">${tag}</span>
          </div>
          <span style="font-size: 18px;">↗</span>
        `;
        item.onmouseenter = () => item.style.background = '#fff';
        item.onmouseleave = () => item.style.background = 'rgba(255,255,255,0.7)';
        item.onclick = () => {
          favoritesModal.classList.remove('open');
          if (currentViewMode === 'book') {
            const idx = poemPages.findIndex(p => p.id === poemId);
            if (idx !== -1) {
              currentBookIndex = idx;
              renderBookPage();
            }
          } else {
            poemEl.style.display = 'flex';
            poemEl.scrollIntoView({ behavior: 'smooth' });
          }
        };
        listEl.appendChild(item);
      });
    }

    favoritesModal.classList.add('open');
    const closeBtn = favoritesModal.querySelector('.modal-close-btn');
    if (closeBtn) closeBtn.focus();
  }

  // Close modals
  document.querySelectorAll('.modal-close-btn, .modal-backdrop').forEach(el => {
    el.addEventListener('click', (e) => {
      if (e.target === el || e.target.classList.contains('modal-close-btn')) {
        document.querySelectorAll('.modal-backdrop').forEach(m => m.classList.remove('open'));
      }
    });
  });

  // The Escape key closes a pop-up too
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    document.querySelectorAll('.modal-backdrop.open').forEach(m => m.classList.remove('open'));
  });

  // --- 9. Stamp Tool (Interactive Doodles) ---
  const stampToolBtn = document.getElementById('stampToolBtn');
  const stampIcons = ['♡', '🌸', '☕', '✦', '✒️', '🕯️', '🌿', '☁️'];
  let currentStampIcon = '♡';

  if (stampToolBtn) {
    stampToolBtn.addEventListener('click', () => {
      isStampModeActive = !isStampModeActive;
      stampToolBtn.classList.toggle('active', isStampModeActive);
      if (stampActiveNotice) stampActiveNotice.classList.toggle('show', isStampModeActive);
      showToast(isStampModeActive ? 'Stamp mode ON: Click anywhere to stamp!' : 'Stamp mode turned off');
    });
  }

  // Stamp selector pills inside notice
  document.querySelectorAll('.stamp-pick-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      currentStampIcon = btn.dataset.stamp;
      document.querySelectorAll('.stamp-pick-btn').forEach(b => b.style.outline = 'none');
      btn.style.outline = '2px solid var(--warm-tan)';
    });
  });

  const clearStampsBtn = document.getElementById('clearStampsBtn');
  if (clearStampsBtn) {
    clearStampsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      document.querySelectorAll('.placed-stamp').forEach(s => s.remove());
      showToast('Cleared placed stamps');
    });
  }

  document.addEventListener('click', (e) => {
    if (!isStampModeActive) return;
    if (e.target.closest('.app-header') || e.target.closest('.modal-backdrop') || e.target.closest('#stampActiveNotice') || e.target.closest('.action-btn')) {
      return;
    }

    const stamp = document.createElement('div');
    stamp.className = 'placed-stamp';
    stamp.textContent = currentStampIcon;
    stamp.style.left = `${e.pageX - 16}px`;
    stamp.style.top = `${e.pageY - 16}px`;
    stamp.style.transform = `rotate(${(Math.random() - 0.5) * 40}deg)`;

    document.body.appendChild(stamp);
    window.AmbientAudio.playPageTurnSound();
  });

  // --- 10. Random Shuffle / Tarot Pick ---
  const shuffleBtn = document.getElementById('shufflePoemBtn');
  if (shuffleBtn) {
    shuffleBtn.addEventListener('click', () => {
      const pool = activeFilter === 'all'
        ? poemPages
        : poemPages.filter(p => p.dataset.tag === activeFilter);
      const chosenPoem = pool[Math.floor(Math.random() * pool.length)] || poemPages[0];
      const randomIndex = poemPages.indexOf(chosenPoem);

      window.AmbientAudio.playPageTurnSound();
      showToast(`Shuffled to: "${chosenPoem.querySelector('.poem-title')?.innerText.trim()}" ✦`);

      if (currentViewMode === 'book') {
        currentBookIndex = randomIndex;
        renderBookPage();
      } else {
        chosenPoem.style.display = 'flex';
        chosenPoem.scrollIntoView({ behavior: 'smooth' });
      }
    });
  }

  // --- 10b. Open a shared book page directly, e.g. #book/moon ---
  const bookHashId = () => (location.hash.match(/^#book\/(.+)$/) || [])[1];

  const openBookHash = () => {
    const id = bookHashId();
    if (!id) return false;
    const index = poemPages.findIndex(p => p.id === id);
    if (index === -1) return false;
    currentBookIndex = index;
    if (currentViewMode === 'book') {
      renderBookPage();
    } else {
      setViewMode('book');
    }
    return true;
  };

  if (!openBookHash()) { /* stay on the cover */ }

  // A shared link pasted while the page is already open must also work
  window.addEventListener('hashchange', openBookHash);

  // --- 11. Toast Notice Helper ---
  let toastTimer = null;
  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove('show');
    }, 2800);
  }
});
