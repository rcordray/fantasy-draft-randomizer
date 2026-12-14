const STORAGE_KEY = 'draft-randomizer-teams';
const SOUND_KEY = 'draft-randomizer-sound';
const MIN_TEAMS = 2;
const MAX_NAME_LENGTH = 30;
const ROLL_MS = 1600;        // Drumroll length for a normal pick
const FINAL_ROLL_MS = 3200;  // Longer drumroll for the #1 pick
const ADVANCE_KEYS = [' ', 'Enter', 'ArrowRight', 'PageDown']; // PageDown = presentation clickers

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

let teams = loadTeams();   // Teams in the order they were entered
let draftOrder = [];       // Shuffled order: draftOrder[0] picks first
let currentPickIndex = 0;
let phase = 'idle';        // 'idle' | 'teaser' | 'rolling' | 'revealed'
let soundOn = readStorage(SOUND_KEY) !== 'off';
let copyResetTimer;

const $ = id => document.getElementById(id);
const mainContent = $('main-content');
const teamInput = $('team-input');
const teamList = $('team-list');
const randomizeButton = $('randomize-button');
const teamAddedAlert = $('team-added-alert');
const inputSection = $('input-section');
const draftSection = $('draft-section');
const resultsSection = $('final-results-section');
const pickNumberText = $('pick-number-text');
const imageContainer = $('image-container');
const textOverlay = $('text-overlay');
const teamNameText = $('team-name-text');
const nextButton = $('next-button');
const revealedList = $('revealed-list');
const pickAnnouncement = $('pick-announcement');
const finalHeading = $('final-heading');
const finalDraftList = $('final-draft-list');
const copyButton = $('copy-button');
const copyStatus = $('copy-status');
const soundButton = $('sound-button');
const fullscreenButton = $('fullscreen-button');
const confettiCanvas = $('confetti-canvas');

$('add-button').addEventListener('click', addTeamFromInput);
randomizeButton.addEventListener('click', startLottery);
nextButton.addEventListener('click', advance);
copyButton.addEventListener('click', copyResults);
$('reroll-button').addEventListener('click', reroll);
$('restart-button').addEventListener('click', editTeams);
soundButton.addEventListener('click', toggleSound);
fullscreenButton.addEventListener('click', toggleFullscreen);

teamInput.addEventListener('keydown', event => {
    if (event.key === 'Enter') addTeamFromInput();
});
teamInput.addEventListener('paste', handlePaste);
document.addEventListener('keydown', handleDraftKeys);
document.addEventListener('fullscreenchange', onFullscreenChange);
window.addEventListener('resize', () => {
    if (phase === 'revealed') fitTeamName();
});

if (document.fullscreenEnabled) fullscreenButton.hidden = false;
renderSoundButton();
updateTeamList();

/* ---------- Storage ---------- */

function readStorage(key) {
    try {
        return localStorage.getItem(key);
    } catch {
        return null; // Storage unavailable (e.g. private browsing)
    }
}

function writeStorage(key, value) {
    try {
        localStorage.setItem(key, value);
    } catch {
        // The app still works without storage
    }
}

function loadTeams() {
    try {
        const saved = JSON.parse(readStorage(STORAGE_KEY));
        return Array.isArray(saved) ? saved : [];
    } catch {
        return [];
    }
}

function saveTeams() {
    writeStorage(STORAGE_KEY, JSON.stringify(teams));
}

/* ---------- Team entry ---------- */

/* Adds names to the list, skipping blanks and duplicates (case-insensitive) */
function addTeams(names) {
    const added = [];
    const skipped = [];
    for (const raw of names) {
        const name = raw.trim().slice(0, MAX_NAME_LENGTH);
        if (!name) continue;
        if (teams.some(team => team.toLowerCase() === name.toLowerCase())) {
            skipped.push(name);
        } else {
            teams.push(name);
            added.push(name);
        }
    }
    if (added.length) {
        saveTeams();
        updateTeamList();
    }
    return { added, skipped };
}

function addTeamFromInput() {
    const name = teamInput.value.trim();
    if (!name) return;

    const { added } = addTeams([name]);
    if (!added.length) {
        teamAddedAlert.textContent = `${name} is already on the list.`;
        teamInput.select();
        return;
    }
    teamInput.value = '';
    teamAddedAlert.textContent = `${name} added to the list.`;
}

/* Pasting several lines adds each line as its own team */
function handlePaste(event) {
    const text = event.clipboardData?.getData('text') ?? '';
    const names = text.split(/[\r\n\t]+/).map(s => s.trim()).filter(Boolean);
    if (names.length < 2) return; // A single name pastes into the box normally

    event.preventDefault();
    const { added, skipped } = addTeams(names);
    const parts = [`Added ${added.length} team${added.length === 1 ? '' : 's'}`];
    if (skipped.length) {
        parts.push(`skipped ${skipped.length} duplicate${skipped.length === 1 ? '' : 's'}`);
    }
    teamAddedAlert.textContent = parts.join(', ') + '.';
}

function updateTeamList() {
    teamList.innerHTML = '';

    teams.forEach((team, index) => {
        const li = document.createElement('li');
        const label = document.createElement('span');
        label.textContent = `${index + 1}. ${team}`;

        const removeButton = document.createElement('button');
        removeButton.type = 'button';
        removeButton.textContent = 'Remove';
        removeButton.setAttribute('aria-label', `Remove ${team}`);
        removeButton.addEventListener('click', () => removeTeam(index));

        li.append(label, removeButton);
        teamList.appendChild(li);
    });

    // Only offer to randomize once there are enough teams to shuffle
    randomizeButton.hidden = teams.length < MIN_TEAMS;
}

function removeTeam(index) {
    const [removed] = teams.splice(index, 1);
    saveTeams();
    updateTeamList();
    teamAddedAlert.textContent = `${removed} removed.`;
}

/* ---------- Lottery ---------- */

/* Unbiased Fisher-Yates shuffle using the browser's cryptographic RNG */
function shuffle(arr) {
    const a = [...arr];
    const random = new Uint32Array(1);
    for (let i = a.length - 1; i > 0; i--) {
        crypto.getRandomValues(random);
        const j = random[0] % (i + 1);
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

function showSection(section) {
    for (const s of [inputSection, draftSection, resultsSection]) {
        s.hidden = s !== section;
    }
    // The reveal screen uses a wider layout for the photo + revealed list
    mainContent.classList.toggle('wide', section === draftSection);
}

function startLottery() {
    draftOrder = shuffle(teams);
    currentPickIndex = draftOrder.length - 1; // Reveal from the last pick up to #1
    revealedList.innerHTML = '';
    teamAddedAlert.textContent = '';
    stopConfetti(); // In case a reroll happens while the last #1 celebration is still falling
    showSection(draftSection);
    showTeaser();
}

/* Step 1 of each pick: announce the pick number with a blank sign */
function showTeaser() {
    phase = 'teaser';
    const isFirst = currentPickIndex === 0;
    pickNumberText.textContent = isFirst ? 'And the #1 pick goes to…' : `Pick #${currentPickIndex + 1}`;
    teamNameText.textContent = '';
    teamNameText.style.fontSize = '';
    teamNameText.classList.remove('flip-in');
    imageContainer.classList.remove('is-number-one');
    nextButton.textContent = 'Reveal';
    nextButton.disabled = false;
    pickNumberText.focus();
}

/* Step 2: drumroll, then flip the team name onto the sign */
function revealPick() {
    phase = 'rolling';
    const isFirst = currentPickIndex === 0;
    const duration = isFirst ? FINAL_ROLL_MS : ROLL_MS;
    const hadFocus = document.activeElement === nextButton;

    nextButton.disabled = true;
    nextButton.textContent = 'Drumroll…';
    draftSection.classList.add('is-rolling');
    playDrumroll(duration, isFirst);

    setTimeout(() => {
        phase = 'revealed';
        draftSection.classList.remove('is-rolling');

        const team = draftOrder[currentPickIndex];
        teamNameText.textContent = team;
        fitTeamName();
        void teamNameText.offsetWidth; // Restart the animation
        teamNameText.classList.add('flip-in');

        pickAnnouncement.textContent = `Pick ${currentPickIndex + 1}: ${team}`;
        addRevealedItem(currentPickIndex, team);

        if (isFirst) {
            imageContainer.classList.add('is-number-one');
            launchConfetti();
        }

        nextButton.disabled = false;
        nextButton.textContent = isFirst ? 'See Final Order' : 'Next Pick';
        if (hadFocus) nextButton.focus(); // Disabling the button dropped its focus
    }, duration);
}

/* Moves the reveal forward one step; ignored while the drumroll plays */
function advance() {
    if (phase === 'teaser') {
        revealPick();
    } else if (phase === 'revealed') {
        currentPickIndex--;
        if (currentPickIndex >= 0) {
            showTeaser();
        } else {
            showFinalResults();
        }
    }
}

function handleDraftKeys(event) {
    if (draftSection.hidden || !ADVANCE_KEYS.includes(event.key)) return;
    // A focused button already handles Space/Enter itself as a click
    if ((event.key === ' ' || event.key === 'Enter') && event.target.closest('button')) return;
    event.preventDefault();
    if (!event.repeat) advance(); // Holding a key shouldn't skip picks
}

/* Shrinks the font until the team name fits within the sign.
   If one very long word still won't fit at a readable size, let it break mid-word. */
function fitTeamName() {
    teamNameText.style.fontSize = '';
    teamNameText.style.overflowWrap = '';
    let size = parseFloat(getComputedStyle(teamNameText).fontSize);
    const overflows = () =>
        teamNameText.scrollWidth > textOverlay.clientWidth ||
        teamNameText.scrollHeight > textOverlay.clientHeight;
    const shrinkTo = min => {
        while (overflows() && size > min) {
            size -= 1;
            teamNameText.style.fontSize = `${size}px`;
        }
    };
    shrinkTo(Math.min(14, size));
    if (overflows()) {
        teamNameText.style.overflowWrap = 'anywhere';
        shrinkTo(8);
    }
}

function makePickItem(index, team) {
    const li = document.createElement('li');
    const badge = document.createElement('span');
    badge.className = 'pick-badge';
    badge.textContent = `#${index + 1}`;
    const name = document.createElement('span');
    name.className = 'pick-team';
    name.textContent = team;
    li.append(badge, name);
    return li;
}

/* Picks are revealed last-to-first, so each new one goes on top */
function addRevealedItem(index, team) {
    revealedList.querySelector('.just-revealed')?.classList.remove('just-revealed');
    const li = makePickItem(index, team);
    li.classList.add('just-revealed');
    revealedList.prepend(li);
}

function showFinalResults() {
    phase = 'idle';
    finalDraftList.innerHTML = '';
    draftOrder.forEach((team, i) => finalDraftList.appendChild(makePickItem(i, team)));
    copyButton.textContent = 'Copy Results';
    showSection(resultsSection);
    finalHeading.focus();
}

function reroll() {
    if (confirm('Reroll the whole lottery? The current draft order will be thrown out.')) {
        startLottery();
    }
}

/* Back to the team list, keeping the teams entered */
function editTeams() {
    phase = 'idle';
    draftOrder = [];
    showSection(inputSection);
    updateTeamList();
    teamInput.focus();
}

/* ---------- Copy results ---------- */

async function copyResults() {
    const text = ['Draft Order', ...draftOrder.map((team, i) => `${i + 1}. ${team}`)].join('\n');
    let ok;
    try {
        await navigator.clipboard.writeText(text);
        ok = true;
    } catch {
        ok = legacyCopy(text); // Older browsers or non-secure pages
    }
    copyButton.textContent = ok ? 'Copied!' : 'Copy failed';
    copyStatus.textContent = ok ? 'Draft order copied to clipboard.' : 'Could not copy the draft order.';
    clearTimeout(copyResetTimer);
    copyResetTimer = setTimeout(() => { copyButton.textContent = 'Copy Results'; }, 2000);
}

function legacyCopy(text) {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    let ok = false;
    try {
        ok = document.execCommand('copy');
    } catch {
        ok = false;
    }
    textarea.remove();
    return ok;
}

/* ---------- Full screen ---------- */

function toggleFullscreen() {
    if (document.fullscreenElement) {
        document.exitFullscreen();
    } else {
        document.documentElement.requestFullscreen().catch(() => {});
    }
}

function onFullscreenChange() {
    fullscreenButton.textContent = document.fullscreenElement ? '⛶ Exit full screen' : '⛶ Full screen';
    if (phase === 'revealed') fitTeamName();
}

/* ---------- Sound (generated with Web Audio, no files needed) ---------- */

let audioCtx;
let noiseBuffer;

function toggleSound() {
    soundOn = !soundOn;
    writeStorage(SOUND_KEY, soundOn ? 'on' : 'off');
    renderSoundButton();
}

function renderSoundButton() {
    soundButton.textContent = soundOn ? '🔊 Sound on' : '🔇 Sound off';
    soundButton.setAttribute('aria-pressed', String(soundOn));
}

function getAudio() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    audioCtx ??= new AudioCtx();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
}

function getNoise(ctx) {
    if (!noiseBuffer) {
        noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    return noiseBuffer;
}

/* One filtered burst of noise: a snare hit or a cymbal */
function noiseHit(ctx, time, { duration, gain, type, freq }) {
    const source = ctx.createBufferSource();
    source.buffer = getNoise(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(gain, time);
    envelope.gain.exponentialRampToValueAtTime(0.001, time + duration);
    source.connect(filter).connect(envelope).connect(ctx.destination);
    source.start(time);
    source.stop(time + duration);
}

/* Low thump under the cymbal for the #1 pick */
function boom(ctx, time) {
    const osc = ctx.createOscillator();
    const envelope = ctx.createGain();
    osc.frequency.setValueAtTime(120, time);
    osc.frequency.exponentialRampToValueAtTime(40, time + 0.6);
    envelope.gain.setValueAtTime(0.8, time);
    envelope.gain.exponentialRampToValueAtTime(0.001, time + 0.8);
    osc.connect(envelope).connect(ctx.destination);
    osc.start(time);
    osc.stop(time + 0.8);
}

/* Snare roll that builds in volume, ending in a crash right as the name appears */
function playDrumroll(ms, isFirst) {
    if (!soundOn) return;
    const ctx = getAudio();
    if (!ctx) return;

    const start = ctx.currentTime + 0.02;
    const end = start + ms / 1000;
    for (let t = start; t < end; t += 0.045) {
        const progress = (t - start) / (end - start);
        noiseHit(ctx, t, { duration: 0.06, gain: 0.12 + 0.35 * progress, type: 'bandpass', freq: 1800 });
    }
    noiseHit(ctx, end, { duration: 1.5, gain: 0.5, type: 'highpass', freq: 5000 });
    if (isFirst) boom(ctx, end);
}

/* ---------- Confetti for the #1 pick ---------- */

let confettiFrame;

function stopConfetti() {
    cancelAnimationFrame(confettiFrame);
    confettiCanvas.getContext('2d').clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
}

function launchConfetti() {
    if (reducedMotion.matches) return;

    const ctx = confettiCanvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const width = window.innerWidth;
    const height = window.innerHeight;
    confettiCanvas.width = width * dpr;
    confettiCanvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const colors = ['#007BFF', '#dc3545', '#f5b700', '#28a745', '#6f42c1', '#fd7e14'];
    const pieces = Array.from({ length: 180 }, () => ({
        x: Math.random() * width,
        y: -20 - Math.random() * height * 0.6,
        w: 6 + Math.random() * 6,
        h: 8 + Math.random() * 8,
        vx: -2 + Math.random() * 4,
        vy: 2 + Math.random() * 3,
        rot: Math.random() * Math.PI,
        vr: -0.2 + Math.random() * 0.4,
        color: colors[Math.floor(Math.random() * colors.length)],
    }));

    const DURATION = 5000;
    const FADE = 1000;
    const startTime = performance.now();
    cancelAnimationFrame(confettiFrame);

    function frame(now) {
        const elapsed = now - startTime;
        ctx.clearRect(0, 0, width, height);
        if (elapsed >= DURATION) return;

        ctx.globalAlpha = Math.min(1, (DURATION - elapsed) / FADE);
        for (const p of pieces) {
            p.x += p.vx;
            p.y += p.vy;
            p.vy += 0.03;
            p.rot += p.vr;
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.fillStyle = p.color;
            ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
            ctx.restore();
        }
        confettiFrame = requestAnimationFrame(frame);
    }
    confettiFrame = requestAnimationFrame(frame);
}
