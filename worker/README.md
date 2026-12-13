# vcr-status Worker

VCR STORY 参加者（162人）の配信状況を返す Cloudflare Worker。haige-status をコピーして改変。

- PLAYERS：タスクボードの vcr-players-merged.json（176件）を、同一Twitchログイン／同一YouTubeチャンネルIDで統合した162人。追加は `PLAYERS` に1行足す
- Twitch：100件ずつ一括確認。両方配信中ならTwitch優先
- YouTube：30分に1回のまとめ確認のみ（Twitch配信中の人は除外）。search.list は使わない。最悪ケースの目安は 1日あたり約8,000ユニット（上限10,000。参加者増で超えやすいので、超えそうなら間隔を延ばす）
- キャッシュ：3分
- CORS：`https://ichibuno.github.io` のみ許可
- 鍵（Secrets）：`TWITCH_CLIENT_ID` / `TWITCH_CLIENT_SECRET` / `YOUTUBE_API_KEY`。コード・GitHubには書かない

## デプロイ（本人作業）
1. Cloudflareで新規Worker `vcr-status` を作成し、`worker.js` を貼って Deploy
2. 設定 → 変数とシークレット に上記3つをシークレットとして登録
3. 発行URLを開き JSON が返ることを確認（`?nocache` でキャッシュ無視）
4. URLが `https://vcr-status.ichibuno-b.workers.dev/` と違う場合は `index.html` の `API` を直す
