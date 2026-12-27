# Turn on famous songs

Charts, search and albums by famous artists come from YouTube. That needs a free key from Google. No payment card is asked for.

## 1. Get a key

1. Sign in at [Google Cloud](https://console.cloud.google.com).
2. Open the project list at the top, choose **New project** and create one with any name.
3. Open [YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com) and press **Enable**.
4. Open [Credentials](https://console.cloud.google.com/apis/credentials), choose **Create credentials**, then **API key**, and copy it.

## 2. Protect it

On the key's page:

- **Application restrictions:** choose **Websites** and add the address you use TuneBox at:

  | TuneBox | Address |
  |---|---|
  | Live demo | `https://damsarachethiyaa-dev.github.io/*` |
  | Windows app, Android app, your own build | `http://localhost:5173/*` |

- **API restrictions:** choose **Restrict key** and tick only **YouTube Data API v3**.

## 3. Give it to TuneBox

Open **Settings**, **Quality**, **Your YouTube key**, paste it and press **Check and save**. It stays on that device, and isn't part of a backup.

Building TuneBox only for yourself? You can also put it in a file named `.env.local`, which git ignores:

```
VITE_YOUTUBE_API_KEY=your-key-here
```

`npm run build` then puts the key inside. Never share that build. `npm run build:public` leaves it out.

## Limits

| What | Free each day |
|---|---|
| Searches on YouTube | 100 |
| Charts, artist pages, song details | 10,000 |

They come back at midnight Pacific time.
