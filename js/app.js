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
      ambientToggleBtn.innerHTML = isPlaying ? '<span>🎵</span> Soundscape: ON' : '<span>🎧</span> Ambient Sound';
      showToast(isPlaying ? 'Ambient soundscape started (Rain, Vinyl, Chords)' : 'Ambient sound paused');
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

  // --- 3. Tag & Mood Filtering ---
  filterPills.forEach(pill => {
    pill.addEventListener('click', () => {
      filterPills.forEach(p => p.classList.remove('active'));
      pill.classList.add('active');

      const filter = pill.dataset.filter;
      if (filter !== 'fav') activeFilter = filter;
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
      poemsScrollContainer.style.display = 'none';
      bookModeWrapper.classList.add('active');
      const hashId = (location.hash.match(/^#book\/(.+)$/) || [])[1];
      const hashIndex = hashId ? poemPages.findIndex(p => p.id === hashId) : -1;
      if (hashIndex !== -1) currentBookIndex = hashIndex;
      renderBookPage();
    } else {
      btnJourneyMode.classList.add('active');
      btnBookMode.classList.remove('active');
      bookModeWrapper.classList.remove('active');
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
    }
  }

  if (btnJourneyMode && btnBookMode) {
    btnJourneyMode.addEventListener('click', () => setViewMode('journey'));
    btnBookMode.addEventListener('click', () => setViewMode('book'));
  }

  function renderBookPage() {
    if (!bookViewport) return;
    window.AmbientAudio.playPageTurnSound();

    const poemToClone = poemPages[currentBookIndex];
    if (!poemToClone) return;

    bookViewport.innerHTML = '';
    const clone = poemToClone.cloneNode(true);
    // A clone must not copy ids: duplicate ids break anchors and screen readers
    clone.removeAttribute('id');
    clone.dataset.poemId = poemToClone.id;
    clone.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
    clone.style.display = 'flex';
    clone.style.minHeight = 'auto';
    clone.style.padding = '30px 10px';

    const card = clone.querySelector('.poem-card');
    if (card) {
      card.classList.add('visible');
      card.style.margin = '0 auto';
    }

    // Attach interactive buttons inside clone
    bindPoemActions(clone, poemToClone.id);
    renderMarginNotesUI(clone, poemToClone.id);

    bookViewport.appendChild(clone);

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
        renderBookPage();
      }
    });
  }

  if (bookNextBtn) {
    bookNextBtn.addEventListener('click', () => {
      if (currentBookIndex < poemPages.length - 1) {
        currentBookIndex++;
        renderBookPage();
      }
    });
  }

  // Keyboard navigation for Book mode
  window.addEventListener('keydown', (e) => {
    if (currentViewMode === 'book') {
      if (e.key === 'ArrowLeft' && currentBookIndex > 0) {
        currentBookIndex--;
        renderBookPage();
      } else if (e.key === 'ArrowRight' && currentBookIndex < poemPages.length - 1) {
        currentBookIndex++;
        renderBookPage();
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
    document.querySelectorAll(`.poem-page#${poemId} .tool-fav-btn, #bookViewport .poem-page[data-poem-id="${poemId}"] .tool-fav-btn`).forEach(btn => {
      btn.classList.toggle('liked', favorites.includes(poemId));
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
    const textToCopy = `"${title}"\n\n${stanzas}\n\n— wornpages ♡\nInstagram: https://www.instagram.com/wornp_ages/?__pwa=1`;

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
  function openCardGenerator(container) {
    if (!cardModal) return;
    const title = container.querySelector('.poem-title')?.innerText.trim() || 'wornpages';
    const stanzas = Array.from(container.querySelectorAll('.stanza')).map(s => s.innerText.trim());
    const excerpt = stanzas.slice(0, 2).join('\n\n'); // top 2 stanzas for neat card

    drawCanvasCard(title, excerpt);
    cardModal.classList.add('open');
  }

  function drawCanvasCard(title, excerpt) {
    const canvas = document.getElementById('poemCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    canvas.width = 600;
    canvas.height = 700;

    // Background Polaroid parchment
    ctx.fillStyle = '#f7efe2';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle paper borders
    ctx.strokeStyle = '#c9a882';
    ctx.lineWidth = 3;
    ctx.strokeRect(20, 20, 560, 660);

    // Decorative tape on top
    ctx.fillStyle = 'rgba(255, 230, 130, 0.75)';
    ctx.save();
    ctx.translate(300, 15);
    ctx.rotate(-0.03);
    ctx.fillRect(-45, 0, 90, 22);
    ctx.restore();

    // Title
    ctx.fillStyle = '#2b1f17';
    ctx.font = 'bold 36px "Dancing Script", cursive, Georgia';
    ctx.textAlign = 'center';
    ctx.fillText(title, 300, 100);

    // Underline
    ctx.strokeStyle = '#af5d3c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(220, 115);
    ctx.lineTo(380, 115);
    ctx.stroke();

    // Body Text
    ctx.fillStyle = '#44352a';
    ctx.font = '20px "Patrick Hand", "Kalam", cursive, Georgia';
    ctx.textAlign = 'left';

    const lines = wrapText(ctx, excerpt, 480);
    let startY = 175;
    lines.forEach(line => {
      ctx.fillText(line, 60, startY);
      startY += 30;
    });

    // Signature stamp
    ctx.fillStyle = '#af5d3c';
    ctx.font = 'bold 24px "Caveat", cursive';
    ctx.textAlign = 'right';
    ctx.fillText('— wornpages ♡', 530, 626);

    // Instagram watermark
    ctx.fillStyle = '#7a5a40';
    ctx.font = '16px "Caveat", cursive';
    ctx.fillText('ig: @wornp_ages', 530, 646);

    // Date watermark
    ctx.fillStyle = '#9a806a';
    ctx.font = '13px monospace';
    ctx.fillText(new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }), 530, 664);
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
      link.download = `wornpages-poem-card.png`;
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
  }

  // Close modals
  document.querySelectorAll('.modal-close-btn, .modal-backdrop').forEach(el => {
    el.addEventListener('click', (e) => {
      if (e.target === el || e.target.classList.contains('modal-close-btn')) {
        document.querySelectorAll('.modal-backdrop').forEach(m => m.classList.remove('open'));
      }
    });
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
