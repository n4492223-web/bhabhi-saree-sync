# Bhabhi Saree — VastraSync 5-Minute Live Setup Guide

Everything runs at **₹0/month** on free tiers for **Bhabhi Saree, Satkodi Complex 2, Ramgarh Thana Chowk**.

## Step 1: Dedicated Shop Google Account (15 GB Free Vault)
1. Create a Gmail for the shop (e.g., `bhabhisaree.ramgarh@gmail.com`).
2. Open [script.google.com](https://script.google.com), click **New Project**, and paste `google-apps-script/Code.gs`.
3. Change `SECRET_TOKEN` to any random 32-character string.
4. Click **Deploy → New deployment → Web app** (*Execute as: Me*, *Who has access: Anyone*) and copy the **Web App URL**.

## Step 2: Free Firebase Project (Real-Time Sync)
1. Open [console.firebase.google.com](https://console.firebase.google.com) on the same Google account and create a **Spark (Free)** project.
2. Enable **Firestore Database** and paste `firestore.rules` into the **Rules** tab.
3. Under **Authentication → Sign-in method**, enable **Anonymous** (for Option A Activation Codes) and optionally **Google** (for muted Option B).
4. Add a **Web App** in Project Settings and copy the `firebaseConfig` JSON.

## Step 3: Put the Website Live & Build the Android APK (GitHub Free)
1. Create a **private GitHub repository** (e.g., `bhabhi-saree-sync`) and upload all files from this ZIP (`website/`, `android-app/`, `.github/`, `firestore.rules`, `google-apps-script/`).
2. In GitHub: go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
3. Go to the **Actions** tab and run **Build VastraSync APK & Deploy Website**:
   - Your website goes live at `https://<your-github-username>.github.io/<repo-name>/`
   - Download `VastraSync-ShopApp-APK` (`app-debug.apk`) from the workflow run artifacts and install it on **Satish Chandra Prasad's phone**, **your phone**, and **staff phones**.

## Step 4: First-Time Configuration Inside the Website
1. Open your live website → click **Staff / Owner Portal** → sign in as **Chirag Prajwal** (default demo Super-Admin code `999999`, change it immediately in Settings!).
2. Open **Settings**:
   - Enter your **GSTIN**, **Shop WhatsApp Number**, **Firebase Config**, and **Apps Script URL + Token**.
   - Generate **Option A 6-digit Activation Codes** for **Satish Chandra Prasad (Owner)** and each **Staff Member**.
3. On **Satish Chandra Prasad's phone only**, open **Settings** inside the Android app and turn ON **Father UPI & Bank SMS Sync** (grant Notification Access + SMS permission once).
