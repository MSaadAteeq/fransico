# Orders

A counter tool for one restaurant. Type a name, tap pictured items or type a note, then tap **Save order**. The same orders show on the website, the Android app, and an iPhone home-screen icon.

Admin PIN is **1234**. Staff PIN is **1111**. Change both before the shop uses this.

Staff can take orders and take cash or card. Admin can also edit the menu, void a bill, and see invoices plus day and month sales.

## Folders

- `website/` — the screens. Host the built files from `website/dist`, or let the server host them.
- `server/` — the API and the photo files. This is the only folder that talks to MongoDB.
- `android/` — the Android app. The install file is `android/Orders.apk`.
- `ios/` — the iPhone icon and the steps to add the site to the home screen.

Do not upload `android/` or `ios/` to the website host.

## Run it on this computer

```powershell
npm install --prefix server
npm install --prefix website
npm run build --prefix website
npm start --prefix server
```

Open http://localhost:3000. Admin PIN `1234`. Staff PIN `1111`.

Give each item a price in Menu before the first real bill. Tax stays 0 until you set `TAX_PERCENT` in `server/.env`. Sales use `REPORT_TZ` (Asia/Karachi).

Orders are stored with MongoDB in `server/data`. They stay there when you restart the server. They are not in the cloud until you set an Atlas address.

## Change the PIN

```powershell
npm run pin --prefix server -- 5678
```

Copy the hash into `ADMIN_PIN_HASH` in `server/.env` and restart the server. For staff, set `STAFF_PIN` to four digits, or store `STAFF_PIN_HASH` the same way. The two PINs must be different.

## Share orders with phones

1. Create a free database at [MongoDB Atlas](https://www.mongodb.com/atlas).
2. Put its connection string in `server/.env` as `MONGODB_URI`.
3. Restart the server.
4. Phones use that server's address.

To keep the database on this PC instead, leave `MONGODB_URI=memory`. The phone must be on the same Wi-Fi. Open `http://THIS-PC-ADDRESS:3000`. If Windows asks, allow Node through the firewall.

`server/.env.example` lists every setting.

## Android

`android/Orders.apk` is built on this PC. You do not open Android Studio.

1. Copy `android/Orders.apk` onto the phone.
2. Open the file.
3. If Android asks, allow install from files.
4. Open **Orders**.

The APK calls the API address that was set when it was built. Rebuild it after that address changes:

```powershell
node scripts/build-apk.mjs
```

## iPhone

There is no Mac on this PC, so there is no App Store file. Add the site to the home screen. The steps are in [ios/README.md](ios/README.md). The icon then opens the order screen full screen.
