import {
  auth,
  db,
  GoogleAuthProvider,
  OAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  collection,
  doc,
  addDoc,
  getDocs,
  query,
  where,
  orderBy,
  onSnapshot,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  writeBatch
} from './firebase-service.js';

const authSection = document.querySelector('#authSection');
const workspaceSection = document.querySelector('#workspaceSection');
const listSetupSection = document.querySelector('#listSetupSection');
const grocerySection = document.querySelector('#grocerySection');
const listCardSection = document.querySelector('#listCardSection');
const connectionStatus = document.querySelector('#connectionStatus');

const googleLoginBtn = document.querySelector('#googleLoginBtn');
const appleLoginBtn = document.querySelector('#appleLoginBtn');
const emailAuthForm = document.querySelector('#emailAuthForm');
const emailSignupBtn = document.querySelector('#emailSignupBtn');
const emailInput = document.querySelector('#emailInput');
const passwordInput = document.querySelector('#passwordInput');
const authMessage = document.querySelector('#authMessage');
const logoutBtn = document.querySelector('#logoutBtn');
const userLabel = document.querySelector('#userLabel');

const createListForm = document.querySelector('#createListForm');
const newListNameInput = document.querySelector('#newListNameInput');
const joinListForm = document.querySelector('#joinListForm');
const joinCodeInput = document.querySelector('#joinCodeInput');
const listMessage = document.querySelector('#listMessage');
const activeListLabel = document.querySelector('#activeListLabel');
const shareCodeLabel = document.querySelector('#shareCodeLabel');
const copyCodeBtn = document.querySelector('#copyCodeBtn');

const addForm = document.querySelector('#addForm');
const itemInput = document.querySelector('#itemInput');
const message = document.querySelector('#message');
const itemsList = document.querySelector('#itemsList');
const emptyState = document.querySelector('#emptyState');
const clearBtn = document.querySelector('#clearBtn');
const grandTotal = document.querySelector('#grandTotal');
const listHeader = document.querySelector('#listHeader');

let currentUser = null;
let activeListId = localStorage.getItem('activeListId') || '';
let activeList = null;
let groceryItems = [];
let unsubscribeItems = null;
let unsubscribeList = null;
let draggedItem = null;

const CAD_FORMATTER = new Intl.NumberFormat('en-CA', {
  style: 'currency',
  currency: 'CAD',
  currencyDisplay: 'code'
});

function setConnectionLabel() {
  connectionStatus.textContent = navigator.onLine ? 'Online sync' : 'Offline mode';
}

window.addEventListener('online', setConnectionLabel);
window.addEventListener('offline', setConnectionLabel);
setConnectionLabel();

function showMessage(element, text = '') {
  element.textContent = text;
}

function centsToInput(cents = 0) {
  return CAD_FORMATTER.format((Number(cents) || 0) / 100);
}

function centsToPriceInput(cents = 0) {
  if (!cents) return '';
  return centsToInput(cents);
}

function moneyToCents(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (!digits) return 0;
  return Number(digits);
}

function itemSubtotalCents(item) {
  const quantity = item.quantity === '' || item.quantity == null ? 1 : Number(item.quantity);
  const safeQuantity = Number.isFinite(quantity) && quantity >= 0 ? quantity : 0;
  return Math.round(safeQuantity * (Number(item.priceCents) || 0));
}

function calculateGrandTotalCents() {
  return groceryItems.reduce((sum, item) => sum + itemSubtotalCents(item), 0);
}

function generateShareCode(name) {
  const prefix = String(name || 'HOME')
    .replace(/[^a-zA-Z]/g, '')
    .slice(0, 4)
    .toUpperCase()
    .padEnd(4, 'X');
  const number = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${number}`;
}

async function updateItem(itemId, updates) {
  if (!activeListId) return;
  await updateDoc(doc(db, 'lists', activeListId, 'items', itemId), {
    ...updates,
    updatedAt: serverTimestamp()
  });
}

async function removeItem(itemId) {
  if (!activeListId) return;
  await deleteDoc(doc(db, 'lists', activeListId, 'items', itemId));
}

function render() {
  itemsList.innerHTML = '';
  const hasItems = groceryItems.length > 0;
  emptyState.hidden = hasItems;
  clearBtn.hidden = !hasItems;
  listHeader.hidden = !hasItems;

  for (const item of groceryItems) {
    const li = document.createElement('li');
    li.className = `shopping-item ${item.purchased ? 'purchased' : ''}`;
    li.dataset.id = item.id;

    li.innerHTML = `
      <button class="drag-handle" type="button" aria-label="Drag item">☰</button>
      <input class="purchased-checkbox" type="checkbox" aria-label="Mark item as purchased" ${item.purchased ? 'checked' : ''}>
      <button class="item-name" type="button" title="Click to edit item name"></button>
      <input class="quantity-input" type="number" min="0" step="any" inputmode="decimal" placeholder="-" value="${item.quantity ?? ''}">
      <input class="price-input" type="text" inputmode="numeric" placeholder="" value="${centsToPriceInput(item.priceCents)}">
      <span class="item-subtotal">${centsToInput(itemSubtotalCents(item))}</span>
      <button class="remove-btn" type="button" aria-label="Remove item">×</button>
    `;

    const itemNameBtn = li.querySelector('.item-name');
    itemNameBtn.textContent = item.name;
    itemNameBtn.addEventListener('click', () => startEditingName(li, item));

    li.querySelector('.remove-btn').addEventListener('click', () => removeItem(item.id));

    li.querySelector('.purchased-checkbox').addEventListener('change', (event) => {
      updateItem(item.id, { purchased: event.target.checked });
    });

    const quantityInput = li.querySelector('.quantity-input');
    quantityInput.addEventListener('input', (event) => {
      const rawValue = event.target.value;
      const quantity = rawValue === '' ? '' : Math.max(0, Number(rawValue));
      updateItem(item.id, { quantity });
    });

    const priceInput = li.querySelector('.price-input');

priceInput.addEventListener('input', (event) => {
  const priceCents = moneyToCents(event.target.value);

  // Atualiza somente o texto mostrado no input
  event.target.value = centsToPriceInput(priceCents);

  // Aguarda o usuário parar de digitar antes de salvar
  scheduleSave(item.id, { priceCents });
});

    enableTouchDrag(li);
    itemsList.appendChild(li);
  }

  grandTotal.textContent = centsToInput(calculateGrandTotalCents());
}
const saveTimers = {};

function scheduleSave(itemId, data) {
  clearTimeout(saveTimers[itemId]);

  saveTimers[itemId] = setTimeout(() => {
    updateItem(itemId, data);
  }, 500); // espera 500ms após parar de digitar
}

function startEditingName(li, item) {
  const button = li.querySelector('.item-name');
  const input = document.createElement('input');
  input.className = 'item-name-edit';
  input.type = 'text';
  input.value = item.name;
  input.maxLength = 80;

  button.replaceWith(input);
  input.focus();
  input.select();

  const saveName = async () => {
    const newName = input.value.trim();
    if (newName && newName !== item.name) {
      await updateItem(item.id, { name: newName });
    } else {
      render();
    }
  };

  input.addEventListener('blur', saveName);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') input.blur();
    if (event.key === 'Escape') render();
  });
}

function enableTouchDrag(li) {
  const handle = li.querySelector('.drag-handle');

  handle.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    draggedItem = li;
    li.classList.add('dragging');
    handle.setPointerCapture(event.pointerId);
  });

  handle.addEventListener('pointermove', (event) => {
    if (!draggedItem) return;
    event.preventDefault();
    const afterElement = getDragAfterElement(itemsList, event.clientY);
    if (afterElement == null) {
      itemsList.appendChild(draggedItem);
    } else {
      itemsList.insertBefore(draggedItem, afterElement);
    }
  });

  const finishDrag = () => {
    if (!draggedItem) return;
    draggedItem.classList.remove('dragging');
    draggedItem = null;
    saveNewOrder();
  };

  handle.addEventListener('pointerup', finishDrag);
  handle.addEventListener('pointercancel', finishDrag);
}

function getDragAfterElement(container, y) {
  const draggableElements = [...container.querySelectorAll('.shopping-item:not(.dragging)')];

  return draggableElements.reduce((closest, child) => {
    const box = child.getBoundingClientRect();
    const offset = y - box.top - box.height / 2;
    if (offset < 0 && offset > closest.offset) {
      return { offset, element: child };
    }
    return closest;
  }, { offset: Number.NEGATIVE_INFINITY }).element;
}

async function saveNewOrder() {
  if (!activeListId) return;
  const orderedIds = [...itemsList.querySelectorAll('.shopping-item')].map(item => item.dataset.id);
  const batch = writeBatch(db);
  orderedIds.forEach((id, index) => {
    batch.update(doc(db, 'lists', activeListId, 'items', id), { order: index, updatedAt: serverTimestamp() });
  });
  await batch.commit();
}

async function selectList(listId) {
  activeListId = listId;
  localStorage.setItem('activeListId', listId);

  if (unsubscribeItems) unsubscribeItems();
  if (unsubscribeList) unsubscribeList();

  unsubscribeList = onSnapshot(doc(db, 'lists', listId), (snapshot) => {
    if (!snapshot.exists()) {
      activeList = null;
      activeListId = '';
      localStorage.removeItem('activeListId');
      showListSetup();
      return;
    }
    activeList = { id: snapshot.id, ...snapshot.data() };
    activeListLabel.textContent = activeList.name || 'Shared grocery list';
    shareCodeLabel.textContent = activeList.code || '----';
    listSetupSection.classList.add('hidden');
    grocerySection.classList.remove('hidden');
    listCardSection.classList.remove('hidden');
  });

  const itemsQuery = query(collection(db, 'lists', listId, 'items'), orderBy('order', 'asc'));
  unsubscribeItems = onSnapshot(itemsQuery, (snapshot) => {
    groceryItems = snapshot.docs.map(document => ({ id: document.id, ...document.data() }));
    render();
  });
}

function showListSetup() {
  activeListLabel.textContent = 'No list selected';
  listSetupSection.classList.remove('hidden');
  grocerySection.classList.add('hidden');
  listCardSection.classList.add('hidden');
  groceryItems = [];
  render();
}

async function findListByCode(code) {
  const normalizedCode = String(code).trim().toUpperCase();
  const listsQuery = query(collection(db, 'lists'), where('code', '==', normalizedCode));
  const snapshot = await getDocs(listsQuery);
  if (snapshot.empty) return null;
  return { id: snapshot.docs[0].id, ...snapshot.docs[0].data() };
}

googleLoginBtn.addEventListener('click', async () => {
  try {
    showMessage(authMessage);
    await signInWithPopup(auth, new GoogleAuthProvider());
  } catch (error) {
    showMessage(authMessage, error.message);
  }
});

appleLoginBtn.addEventListener('click', async () => {
  try {
    showMessage(authMessage);
    const provider = new OAuthProvider('apple.com');
    provider.addScope('email');
    provider.addScope('name');
    await signInWithPopup(auth, provider);
  } catch (error) {
    showMessage(authMessage, error.message);
  }
});

emailAuthForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    showMessage(authMessage);
    await signInWithEmailAndPassword(auth, emailInput.value.trim(), passwordInput.value);
  } catch (error) {
    showMessage(authMessage, error.message);
  }
});

emailSignupBtn.addEventListener('click', async () => {
  try {
    showMessage(authMessage);
    await createUserWithEmailAndPassword(auth, emailInput.value.trim(), passwordInput.value);
  } catch (error) {
    showMessage(authMessage, error.message);
  }
});

logoutBtn.addEventListener('click', async () => {
  await signOut(auth);
});

createListForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!currentUser) return;
  const name = newListNameInput.value.trim();
  if (!name) return;

  try {
    showMessage(listMessage);
    let code = generateShareCode(name);
    let existing = await findListByCode(code);
    while (existing) {
      code = generateShareCode(name);
      existing = await findListByCode(code);
    }

    const listRef = await addDoc(collection(db, 'lists'), {
      name,
      code,
      ownerId: currentUser.uid,
      memberIds: [currentUser.uid],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    newListNameInput.value = '';
    await selectList(listRef.id);
  } catch (error) {
    showMessage(listMessage, error.message);
  }
});

joinListForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!currentUser) return;

  try {
    showMessage(listMessage);
    const foundList = await findListByCode(joinCodeInput.value);
    if (!foundList) {
      showMessage(listMessage, 'List not found. Check the code and try again.');
      return;
    }

    const memberIds = Array.isArray(foundList.memberIds) ? foundList.memberIds : [];
    if (!memberIds.includes(currentUser.uid)) {
      await updateDoc(doc(db, 'lists', foundList.id), {
        memberIds: [...memberIds, currentUser.uid],
        updatedAt: serverTimestamp()
      });
    }

    joinCodeInput.value = '';
    await selectList(foundList.id);
  } catch (error) {
    showMessage(listMessage, error.message);
  }
});

copyCodeBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(shareCodeLabel.textContent);
    copyCodeBtn.textContent = 'Copied';
    setTimeout(() => copyCodeBtn.textContent = 'Copy code', 1200);
  } catch {
    showMessage(message, 'Could not copy the code.');
  }
});

addForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!activeListId) return;
  const name = itemInput.value.trim();
  if (!name) {
    showMessage(message, 'Please enter an item name.');
    return;
  }

  await addDoc(collection(db, 'lists', activeListId, 'items'), {
    name,
    quantity: '',
    priceCents: 0,
    purchased: false,
    order: Date.now(),
    createdBy: currentUser.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  itemInput.value = '';
  showMessage(message);
});

clearBtn.addEventListener('click', async () => {
  if (!activeListId || groceryItems.length === 0) return;
  const confirmed = confirm('Clear all items from this list?');
  if (!confirmed) return;

  const batch = writeBatch(db);
  groceryItems.forEach(item => batch.delete(doc(db, 'lists', activeListId, 'items', item.id)));
  await batch.commit();
});

onAuthStateChanged(auth, async (user) => {
  currentUser = user;

  if (!user) {
    authSection.classList.remove('hidden');
    workspaceSection.classList.add('hidden');
    activeList = null;
    groceryItems = [];
    if (unsubscribeItems) unsubscribeItems();
    if (unsubscribeList) unsubscribeList();
    render();
    return;
  }

  authSection.classList.add('hidden');
  workspaceSection.classList.remove('hidden');
  userLabel.textContent = user.displayName || user.email || 'Signed in';

  if (activeListId) {
    await selectList(activeListId);
  } else {
    showListSetup();
  }
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js');
  });
}
