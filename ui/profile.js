import { grades, topics, normalizeProfile } from '../logic/curriculum.js';
import { loadLearningProfile, saveLearningProfile } from '../logic/storageManager.js';
import { updateLatestSaveForAction } from '../logic/saveGameManager.js';
import { openSaveGameImport } from './saveGameUI.js';

export const currentProfile = () => normalizeProfile(loadLearningProfile());

export function editProfile(onSave) {
  const saved = currentProfile();
  const dialog = document.createElement('dialog');
  dialog.className = 'learning';
  dialog.setAttribute('aria-labelledby','learning-title');
  dialog.innerHTML = `
    <div class="school">BAYERN · MATHEMATIK</div>
    <h2 id="learning-title">In welcher Klasse bist du?</h2>
    <form>
      <select aria-label="Klasse" required>
        <option value="" disabled selected>Klasse auswählen …</option>
        ${['Grundschule','Gymnasium'].map((school,i) => `
          <optgroup label="${school}">
          ${grades.map((_,g) => g && (g>4) === Boolean(i) ?
            `<option value="${g}">${g}. Klasse · ${school}</option>` : '').join('')}
          </optgroup>`).join('')}
      </select>
      <div class="choices"></div>
      <p>Du kannst deine Themen jederzeit im Menü ☰ ändern. Erledigte Runden bleiben erhalten.</p>
      <div role="alert"></div>
      <button class="go" disabled>${saved ? 'Speichern' : 'Los geht’s'}</button>
      ${saved ? '' : '<div class="onboarding-import-separator">oder</div><button type="button" class="btn-secondary" id="onboarding-load-save">📂 Spielstand laden</button>'}
      ${saved ? '<button type="button">Abbrechen</button>' : ''}
    </form>`;
  const form = dialog.querySelector('form');
  const select = form.querySelector('select');
  const choices = form.querySelector('.choices');
  const selected = () => normalizeProfile({grade:Number(select.value), topics:new FormData(form).getAll('topic')});
  function render() {
    const grade = Number(select.value);
    const active = saved?.grade === grade ? saved.topics : grades[grade][0];
    choices.innerHTML = grades[grade].map((group,i) => `
      <fieldset><legend>${i ? 'Was hattet ihr schon?' : grade === 1 ? 'Zum Einstieg' : 'Wiederholung'}</legend>
      ${group.map(id => `<label><input type="checkbox" name="topic" value="${id}" ${active.includes(id) ? 'checked' : ''}>
        ${topics[id][0]}</label>`).join('')}</fieldset>`).join('');
  }
  select.onchange = render;
  form.onchange = () => { form.querySelector('.go').disabled = !selected(); };
  if (saved) {
    select.value = saved.grade;
    render();
    form.onchange();
    form.querySelector('[type=button]').onclick = () => dialog.close();
  } else dialog.oncancel = event => event.preventDefault();
  if (!saved) {
    form.querySelector('#onboarding-load-save').addEventListener('click', () => {
      openSaveGameImport({ onRestored: () => window.location.reload() });
    });
  }
  dialog.onclose = () => dialog.remove();
  form.onsubmit = event => {
    event.preventDefault();
    const profile = selected();
    if (!profile) return;
    if (!saveLearningProfile(profile)) {
      form.querySelector('[role=alert]').textContent = 'Speichern fehlgeschlagen. Bitte Gerätespeicher prüfen.';
      return;
    }
    updateLatestSaveForAction('profile-change');
    dialog.close();
    onSave();
  };
  document.body.append(dialog);
  dialog.showModal();
}
