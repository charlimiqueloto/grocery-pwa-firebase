# Grocery Together - Firebase Collaborative PWA

This is a vanilla JavaScript, HTML, and CSS PWA for a collaborative grocery list.

## Features

- Firebase Authentication
  - Google login
  - Apple login
  - Email/password login
- Firestore database
- Shared grocery list by invite code
- Join Grocery List flow
- Real-time sync between users
- Offline support through Firebase persistence and PWA service worker
- Editable item names
- Quantity and CAD price fields
- CAD currency mask
- Purchased checkbox
- Drag-and-drop reorder using pointer events for iPhone touch support

## Do I need a Firebase account?

Yes. You need a free Firebase account/project.

## Firebase setup

1. Go to Firebase Console.
2. Create a new project.
3. Add a Web App.
4. Copy the Firebase config object.
5. Paste the values into:

```txt
js/firebase-config.js
```

## Enable Authentication

In Firebase Console:

1. Go to Authentication.
2. Click Get started.
3. Enable these sign-in providers:
   - Email/Password
   - Google
   - Apple, optional for now. Apple requires extra Apple Developer configuration.

Important: Google and Email work immediately. Apple can require Apple Developer setup, so you can leave it disabled until later.

## Enable Firestore

1. Go to Firestore Database.
2. Create database.
3. Start in test mode for quick testing.
4. Choose a region close to you.

For development only, you can use these temporary rules:

```js
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /lists/{listId} {
      allow create: if request.auth != null;
      allow read, update, delete: if request.auth != null && request.auth.uid in resource.data.memberIds;

      match /items/{itemId} {
        allow read, write: if request.auth != null &&
          request.auth.uid in get(/databases/$(database)/documents/lists/$(listId)).data.memberIds;
      }
    }
  }
}
```

## GitHub Pages

You can continue using the same GitHub repository.

Suggested workflow:

```bash
git checkout firebase-collaboration
# replace your current files with these files
git add .
git commit -m "Add Firebase collaboration version"
git push origin firebase-collaboration
```

When ready, merge to main and GitHub Pages will deploy the updated app.

## Notes

- The app still installs on iPhone as a PWA.
- The home screen icon does not need to be recreated after updates.
- The first load needs internet.
- Shared grocery data is stored in Firestore, not localStorage.
