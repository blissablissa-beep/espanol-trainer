# Español Trainer

スペイン語検定対策のための語彙トレーナー（静的PWA）。
English Trainer / Italiano Trainer と同じ形式で、意味だけでなく
語感・語源・コロケーション・活用まで一枚のカードで学べます。

## 使い方

静的サーバーで開いてください（`file://` ではデータ読み込みと
Service Worker が動きません）。

```sh
python3 -m http.server 8000
# http://localhost:8000/ を開く
```

- **Today**: 日替わりで5語のカードを表示。Shuffle で引き直せます。
- **Dictionary**: 全語彙の一覧。レベル（A1〜C2）と品詞で絞り込み、検索もできます。
- **ブックマーク**: ★を付けた語だけを表示します。
- **Quiz**: 10問1セット（意味4択と例文穴埋めが半々）。全カード／苦手／ブックマーク／レベル別（A1から等）で出題でき、スコア履歴は端末内に保存されます。
- カードの 🔊 でスペイン語（es-ES）の読み上げ、JA/ES ボタンで表示言語切替。
- 理解度ボタン（もう一度／難しい／理解／定着）とブックマークは
  localStorage（`esn_` プレフィックス）に保存されます。

## データ

`data/words.json` に語彙データを収録しています。各エントリは
`id / sid / word / ipa / level / frequency / grammar / usage /
meaning{ja,es} / nuance{ja,es} / etymology{ja,es} / minimal /
synonyms / equivalents / collocations / examples` を持ち、
動詞はさらに `conjugations` を持ちます。

語彙を増やす場合は `data/words2.json` などを作成し、
`app.js` の `DATA_FILES` に追加してください
（存在しないファイルは読み飛ばされます）。
