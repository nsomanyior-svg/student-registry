import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  onSnapshot,
  runTransaction,
  writeBatch
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

const firebaseConfig = {
  apiKey: "AIzaSyBmEVXQLvac3Qs7JkbUSM1FqcfRLsCD5yo",
  authDomain: "registry-ee5f2.firebaseapp.com",
  projectId: "registry-ee5f2",
  storageBucket: "registry-ee5f2.firebasestorage.app",
  messagingSenderId: "747063087661",
  appId: "1:747063087661:web:d68cf7868de0487b469ea4",
  measurementId: "G-NSBTFF5W4Y"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

const MY_MATRICULE_KEY = 'student_my_matricule_v1';
const LECTURER_PIN = '54325';
const PAGE_SIZE = 50;

const state = {
  view: 'student',
  lecturerUnlocked: false,
  courseTitle: 'PAR409 — Research Project in Parasitology',
  students: [],
  initialSyncDone: false,
  myMatricule: null,
  isEditingOwn: false,
  search: '',
  sort: 'newest',
  page: 1
};

function loadMyMatricule() {
  try {
    const saved = localStorage.getItem(MY_MATRICULE_KEY);
    if (saved) state.myMatricule = saved;
  } catch (err) {
    // Ignore storage errors
  }
}

function saveMyMatricule(mat) {
  state.myMatricule = mat;
  try {
    if (mat) localStorage.setItem(MY_MATRICULE_KEY, mat);
    else localStorage.removeItem(MY_MATRICULE_KEY);
  } catch (err) {
    // Ignore storage errors
  }
}

function formatDateToday() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function toTitleCase(str) {
  return String(str)
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .replace(/(?:^|\s|-|')\S/g, (ch) => ch.toUpperCase());
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getFilteredAndSorted() {
  const q = state.search.trim().toLowerCase();
  let list = state.students;
  if (q) {
    list = list.filter((s) =>
      s.name.toLowerCase().includes(q) || s.matricule.toLowerCase().includes(q)
    );
  }
  const sorted = list.slice();
  if (state.sort === 'newest') sorted.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  else if (state.sort === 'oldest') sorted.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  else if (state.sort === 'name') sorted.sort((a, b) => a.name.localeCompare(b.name));
  else if (state.sort === 'matricule') sorted.sort((a, b) => a.matricule.localeCompare(b.matricule));
  return sorted;
}

function renderCourseTitle() {
  document.getElementById('headerCourseTitle').textContent = state.courseTitle;
  document.getElementById('formCourseBadge').textContent = state.courseTitle.split('—')[0].trim() || state.courseTitle;
  document.getElementById('kpiCourse').textContent = state.courseTitle;
  document.getElementById('printTitle').textContent = state.courseTitle;
}

function renderStudentFormState() {
  const form = document.getElementById('studentForm');
  const receiptBox = document.getElementById('submissionReceipt');
  const heading = document.getElementById('formHeading');
  const subtitle = document.getElementById('formSubtitle');
  const submitBtn = document.getElementById('submitBtn');
  const cancelEditBtn = document.getElementById('cancelEditBtn');
  const errorBox = document.getElementById('formError');

  errorBox.classList.add('hidden');

  const myEntry = state.myMatricule
    ? state.students.find((s) => s.matricule === state.myMatricule)
    : null;

  if (!myEntry) {
    if (state.initialSyncDone && state.myMatricule) {
      saveMyMatricule(null);
    }
    state.isEditingOwn = false;
    heading.textContent = 'Submit Your Details';
    subtitle.textContent = 'Enter your full name and matricule number exactly as they appear on your student ID.';
    submitBtn.textContent = 'Submit Registration';
    cancelEditBtn.classList.add('hidden');
    form.classList.remove('hidden');
    receiptBox.classList.add('hidden');
    return;
  }

  if (state.isEditingOwn) {
    heading.textContent = 'Edit Your Details';
    subtitle.textContent = 'Update your name or matricule below and save your changes.';
    submitBtn.textContent = 'Save Changes';
    cancelEditBtn.classList.remove('hidden');
    form.classList.remove('hidden');
    receiptBox.classList.add('hidden');
  } else {
    heading.textContent = 'Registration Complete';
    subtitle.textContent = 'Only one submission is allowed per student. If you made a mistake, you can edit your own details below.';
    form.classList.add('hidden');
    document.getElementById('receiptDetails').textContent = `${toTitleCase(myEntry.name)} (${myEntry.matricule})`;
    receiptBox.classList.remove('hidden');
  }
}

function renderTabs() {
  const tabStudent = document.getElementById('tabStudent');
  const tabLecturer = document.getElementById('tabLecturer');
  const studentView = document.getElementById('studentView');
  const lecturerView = document.getElementById('lecturerView');

  if (state.view === 'student') {
    tabStudent.classList.add('active');
    tabLecturer.classList.remove('active');
    studentView.classList.remove('hidden');
    lecturerView.classList.add('hidden');
    renderStudentFormState();
  } else {
    tabLecturer.classList.add('active');
    tabStudent.classList.remove('active');
    lecturerView.classList.remove('hidden');
    studentView.classList.add('hidden');
  }
}

function renderTable() {
  const filtered = getFilteredAndSorted();
  const total = state.students.length;
  const filteredCount = filtered.length;
  const totalPages = Math.max(1, Math.ceil(filteredCount / PAGE_SIZE));
  if (state.page > totalPages) state.page = totalPages;

  document.getElementById('navCountBadge').textContent = total.toLocaleString();
  document.getElementById('kpiTotal').textContent = total.toLocaleString();
  document.getElementById('kpiFiltered').textContent = filteredCount.toLocaleString();
  document.getElementById('printMeta').textContent = `Total Students: ${filteredCount} • Date: ${formatDateToday()}`;

  const tbody = document.getElementById('studentTableBody');
  const emptyState = document.getElementById('emptyState');
  const paginationBar = document.getElementById('paginationBar');

  if (filteredCount === 0) {
    tbody.innerHTML = '';
    emptyState.classList.remove('hidden');
    paginationBar.classList.add('hidden');
    return;
  }

  emptyState.classList.add('hidden');
  paginationBar.classList.remove('hidden');

  const startIdx = (state.page - 1) * PAGE_SIZE;
  const pageItems = filtered.slice(startIdx, startIdx + PAGE_SIZE);

  tbody.innerHTML = pageItems.map((s, idx) => `
    <tr>
      <td class="col-num">${startIdx + idx + 1}</td>
      <td class="mat-cell">${escapeHtml(s.matricule)}</td>
      <td>${escapeHtml(toTitleCase(s.name))}</td>
      <td class="col-action no-print">
        <button type="button" class="delete-btn" data-delete-mat="${escapeHtml(s.matricule)}" aria-label="Remove ${escapeHtml(s.name)}">&times;</button>
      </td>
    </tr>
  `).join('');

  const endIdx = Math.min(startIdx + PAGE_SIZE, filteredCount);
  document.getElementById('paginationInfo').textContent = `Showing ${startIdx + 1}–${endIdx} of ${filteredCount.toLocaleString()}`;
  document.getElementById('pageNumberLabel').textContent = `Page ${state.page} of ${totalPages}`;
  document.getElementById('prevPageBtn').disabled = state.page <= 1;
  document.getElementById('nextPageBtn').disabled = state.page >= totalPages;
}

async function fetchAllData() {
  try {
    const [studentsSnap, courseSnap] = await Promise.all([
      getDocs(collection(db, 'students')),
      getDoc(doc(db, 'settings', 'course'))
    ]);
    state.students = studentsSnap.docs.map((d) => d.data());
    state.initialSyncDone = true;
    if (courseSnap.exists() && courseSnap.data().title) {
      state.courseTitle = courseSnap.data().title;
      renderCourseTitle();
    }
    renderTable();
    if (state.view === 'student') renderStudentFormState();
  } catch (err) {
    showToast(`Database error: ${err.message}`, 'error');
  }
}

// Live listener (works automatically outside proxied dev environments)
onSnapshot(
  collection(db, 'students'),
  (snapshot) => {
    state.students = snapshot.docs.map((d) => d.data());
    state.initialSyncDone = true;
    renderTable();
    if (state.view === 'student') renderStudentFormState();
  },
  () => {}
);

onSnapshot(
  doc(db, 'settings', 'course'),
  (snap) => {
    if (snap.exists() && snap.data().title) {
      state.courseTitle = snap.data().title;
      renderCourseTitle();
    }
  },
  () => {}
);

// Tab switching with password lock
document.getElementById('tabStudent').addEventListener('click', () => {
  state.view = 'student';
  renderTabs();
});

document.getElementById('tabLecturer').addEventListener('click', () => {
  if (!state.lecturerUnlocked) {
    const input = document.getElementById('lecturerPasswordInput');
    input.value = '';
    document.getElementById('passwordError').classList.add('hidden');
    document.getElementById('passwordModal').classList.remove('hidden');
    input.focus();
    return;
  }
  state.view = 'lecturer';
  renderTabs();
  fetchAllData();
});

document.getElementById('cancelPasswordBtn').addEventListener('click', () => {
  document.getElementById('passwordModal').classList.add('hidden');
});

document.getElementById('passwordForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = document.getElementById('lecturerPasswordInput');
  const errorBox = document.getElementById('passwordError');

  if (input.value.trim() === LECTURER_PIN) {
    state.lecturerUnlocked = true;
    document.getElementById('passwordModal').classList.add('hidden');
    state.view = 'lecturer';
    renderTabs();
    fetchAllData();
    showToast('Lecturer view unlocked.', 'success');
  } else {
    errorBox.classList.remove('hidden');
    input.select();
    input.focus();
  }
});

document.getElementById('editMyEntryBtn').addEventListener('click', () => {
  const myEntry = state.students.find((s) => s.matricule === state.myMatricule);
  if (!myEntry) return;
  document.getElementById('studentName').value = toTitleCase(myEntry.name);
  document.getElementById('studentMatricule').value = myEntry.matricule;
  state.isEditingOwn = true;
  renderStudentFormState();
  document.getElementById('studentName').focus();
});

document.getElementById('cancelEditBtn').addEventListener('click', () => {
  state.isEditingOwn = false;
  renderStudentFormState();
});

document.getElementById('studentForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nameInput = document.getElementById('studentName');
  const matInput = document.getElementById('studentMatricule');
  const errorBox = document.getElementById('formError');
  const submitBtn = document.getElementById('submitBtn');

  const name = toTitleCase(nameInput.value);
  const matricule = matInput.value.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');

  errorBox.classList.add('hidden');

  if (name.length < 2) {
    errorBox.textContent = 'Please enter your full name.';
    errorBox.classList.remove('hidden');
    nameInput.focus();
    return;
  }
  if (matricule.length < 4) {
    errorBox.textContent = 'Please enter a valid matricule number (at least 4 letters/numbers).';
    errorBox.classList.remove('hidden');
    matInput.focus();
    return;
  }

  submitBtn.disabled = true;
  const originalBtnText = submitBtn.textContent;
  submitBtn.textContent = 'Saving...';

  try {
    if (state.isEditingOwn && state.myMatricule) {
      const oldMat = state.myMatricule;
      let savedCreatedAt = Date.now();

      await runTransaction(db, async (transaction) => {
        const oldRef = doc(db, 'students', oldMat);
        const newRef = doc(db, 'students', matricule);
        const oldSnap = await transaction.get(oldRef);
        savedCreatedAt = oldSnap.exists() ? oldSnap.data().createdAt : Date.now();

        if (matricule !== oldMat) {
          const newSnap = await transaction.get(newRef);
          if (newSnap.exists()) {
            throw new Error(`Matricule ${matricule} is already registered to another student.`);
          }
          transaction.delete(oldRef);
        }

        transaction.set(newRef, { name, matricule, createdAt: savedCreatedAt });
      });

      state.students = state.students.filter((s) => s.matricule !== oldMat);
      state.students.push({ name, matricule, createdAt: savedCreatedAt });
      saveMyMatricule(matricule);
      state.isEditingOwn = false;
      renderTable();
      renderStudentFormState();
      showToast('Your details have been updated.', 'success');
    } else {
      if (state.myMatricule && state.students.some((s) => s.matricule === state.myMatricule)) {
        renderStudentFormState();
        return;
      }

      const createdAt = Date.now();
      await runTransaction(db, async (transaction) => {
        const ref = doc(db, 'students', matricule);
        const snap = await transaction.get(ref);
        if (snap.exists()) {
          throw new Error(`Matricule ${matricule} is already registered.`);
        }
        transaction.set(ref, { name, matricule, createdAt });
      });

      state.students.push({ name, matricule, createdAt });
      saveMyMatricule(matricule);
      nameInput.value = '';
      matInput.value = '';
      renderTable();
      renderStudentFormState();
      showToast('Registration recorded!', 'success');
    }
  } catch (err) {
    errorBox.textContent = err.message || 'Could not save registration. Please try again.';
    errorBox.classList.remove('hidden');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = originalBtnText;
  }
});

document.getElementById('searchInput').addEventListener('input', (e) => {
  state.search = e.target.value;
  state.page = 1;
  renderTable();
});

document.getElementById('sortSelect').addEventListener('change', (e) => {
  state.sort = e.target.value;
  state.page = 1;
  renderTable();
});

document.getElementById('prevPageBtn').addEventListener('click', () => {
  if (state.page > 1) { state.page--; renderTable(); }
});

document.getElementById('nextPageBtn').addEventListener('click', () => {
  const totalPages = Math.max(1, Math.ceil(getFilteredAndSorted().length / PAGE_SIZE));
  if (state.page < totalPages) { state.page++; renderTable(); }
});

document.getElementById('studentTableBody').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-delete-mat]');
  if (!btn) return;
  const mat = btn.getAttribute('data-delete-mat');
  try {
    await deleteDoc(doc(db, 'students', mat));
    state.students = state.students.filter((s) => s.matricule !== mat);
    if (state.myMatricule === mat) {
      saveMyMatricule(null);
      state.isEditingOwn = false;
    }
    renderTable();
    showToast('Entry removed.');
  } catch (err) {
    showToast(`Failed to remove: ${err.message}`, 'error');
  }
});

document.getElementById('editCourseBtn').addEventListener('click', () => {
  document.getElementById('courseTitleInput').value = state.courseTitle;
  document.getElementById('courseEditorPanel').classList.remove('hidden');
});

document.getElementById('cancelCourseBtn').addEventListener('click', () => {
  document.getElementById('courseEditorPanel').classList.add('hidden');
});

document.getElementById('saveCourseBtn').addEventListener('click', async () => {
  const val = document.getElementById('courseTitleInput').value.trim();
  if (val) {
    try {
      await setDoc(doc(db, 'settings', 'course'), { title: val });
      state.courseTitle = val;
      renderCourseTitle();
      showToast('Course title updated for everyone.', 'success');
    } catch (err) {
      showToast(`Failed to update title: ${err.message}`, 'error');
    }
  }
  document.getElementById('courseEditorPanel').classList.add('hidden');
});

document.getElementById('clearAllBtn').addEventListener('click', () => {
  if (state.students.length === 0) return;
  document.getElementById('confirmModal').classList.remove('hidden');
});

document.getElementById('cancelClearBtn').addEventListener('click', () => {
  document.getElementById('confirmModal').classList.add('hidden');
});

document.getElementById('confirmClearBtn').addEventListener('click', async () => {
  const btn = document.getElementById('confirmClearBtn');
  btn.disabled = true;
  btn.textContent = 'Clearing...';
  try {
    const list = state.students.slice();
    for (let i = 0; i < list.length; i += 450) {
      const batch = writeBatch(db);
      list.slice(i, i + 450).forEach((s) => {
        batch.delete(doc(db, 'students', s.matricule));
      });
      await batch.commit();
    }
    state.students = [];
    saveMyMatricule(null);
    state.isEditingOwn = false;
    state.page = 1;
    renderTable();
    document.getElementById('confirmModal').classList.add('hidden');
    showToast('All student records cleared.');
  } catch (err) {
    showToast(`Failed to clear: ${err.message}`, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Yes, Clear All';
  }
});

document.getElementById('exportCsvBtn').addEventListener('click', () => {
  const rows = getFilteredAndSorted();
  if (!rows.length) return showToast('No records to export.', 'error');
  const lines = [
    'No,Matricule,Full Name',
    ...rows.map((s, idx) => `${idx + 1},"${s.matricule.replace(/"/g, '""')}","${toTitleCase(s.name).replace(/"/g, '""')}"`)
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `student_registry_${rows.length}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  showToast(`Exported ${rows.length.toLocaleString()} students to CSV.`, 'success');
});

document.getElementById('downloadPdfBtn').addEventListener('click', () => {
  const rows = getFilteredAndSorted();
  if (!rows.length) return showToast('No records to export to PDF.', 'error');

  if (window.jspdf && window.jspdf.jsPDF) {
    const { jsPDF } = window.jspdf;
    const docPdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    docPdf.setFontSize(15);
    docPdf.text(state.courseTitle, 14, 16);
    docPdf.setFontSize(9.5);
    docPdf.setTextColor(100, 116, 139);
    docPdf.text(`Total Students: ${rows.length.toLocaleString()}   |   Date: ${formatDateToday()}`, 14, 22);

    docPdf.autoTable({
      startY: 27,
      head: [['#', 'Matricule', 'Full Name']],
      body: rows.map((s, idx) => [String(idx + 1), s.matricule, toTitleCase(s.name)]),
      styles: { fontSize: 9, cellPadding: 2.4 },
      headStyles: { fillColor: [79, 70, 229], textColor: 255 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      didDrawPage: (data) => {
        docPdf.setFontSize(8);
        docPdf.setTextColor(148, 163, 184);
        docPdf.text(
          `Page ${data.pageNumber} of ${docPdf.internal.getNumberOfPages()}`,
          docPdf.internal.pageSize.getWidth() - 14,
          docPdf.internal.pageSize.getHeight() - 8,
          { align: 'right' }
        );
      }
    });

    const safeName = state.courseTitle.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    docPdf.save(`${safeName || 'student_registry'}_${rows.length}.pdf`);
    showToast(`PDF downloaded (${rows.length.toLocaleString()} students).`, 'success');
    return;
  }

  window.print();
});

loadMyMatricule();
renderCourseTitle();
renderTabs();
renderTable();
fetchAllData();