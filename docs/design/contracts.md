# 公開契約と同期

以下は実装時の契約設計。型名・フィールドの意味を先に固定し、具体的なスキーマと型定義はL-01で作る。図や型の例は、現在実行できるコードではない。

## 1 UIの窓口

UIへ渡す`GameClient`は、状態購読、操作、表示用イベントの購読を提供する。接続・音声の具体的な実装は起動処理から注入する。

```ts
interface GameClient {
  getSnapshot(): Readonly<GameView>;
  subscribe(listener: (view: Readonly<GameView>) => void): () => void;
  subscribeEffects(listener: (event: Readonly<PresentationEvent>) => void): () => void;
  actions: GameActions;
  dispose(): void;
}

interface GameActions {
  createRoom(): Promise<ActionResult>;
  joinRoom(roomCode: string): Promise<ActionResult>;
  ready(): Promise<ActionResult>;
  startBattle(): Promise<ActionResult>;
  acknowledgeResult(): Promise<ActionResult>;
  leaveRoom(): Promise<ActionResult>;
  enableHostAudio(): Promise<ActionResult>;
  press(input: InputSignal): void;
  release(input: InputSignal): void;
  cancelInput(input: InputSignal): void;
}
```

`availability`は操作ごとの可否の正本で、UIはこれだけを見て有効・無効を決める。フェーズ・役割・人数からの独自判定をUIへ複製しない。無効の理由は表示用の文言をUIが持ち、サーバーは実行時に再検証する。

`GameActions`の一覧はゲーム操作と実行環境の入口。ホスト専用操作と参加者専用操作を型・実行時の両方で分ける。`startBattle`は`lobby`では初回、`ended`では同じ部屋の新しいbattleを始める。終了後からの開始は接続中の参加者を自動readyにし、席・図形・名前を保つ。`acknowledgeResult`は確認を通知するだけで、UIが次の問題の開始時刻を決めるものではない。進行方法・時間はタイミング方針で決める。

`ActionResult`は成功または安定したエラーコードを返す。例: `ROOM_FULL / ROOM_NOT_FOUND / NOT_HOST / NOT_READY / INVALID_NAME / INVALID_AVATAR / INVALID_PHASE / AUDIO_UNAVAILABLE / CONFIG_INCOMPLETE`。表示メッセージはUI側で編集可能にする。`/ws` の操作応答はクライアントの `requestId` を保持し、成功時も `action_result`、失敗時は `Error`（同じ `requestId` と安定コード）で返す。表示用の部屋コードは `GameView.roomCode` と `/tickets` 応答で受け取り、内部の `roomId` と区別する。

`InputSignal`は入力所有者ID、イベント発生時刻、時刻の基準、入力種別というプリミティブなデータだけを持つ。DOMイベントそのものをドメインへ渡さない。ブラウザー入力アダプターが正規化し、UIは押下・解放の転送に専念する。

## 2 読み取りモデル

| モデル | 必須の情報 |
|---|---|
| `GameView` | role、接続状態、roomCode・roomId（表示用コードと内部IDを区別）、battleId、roundId、epoch、revision、phase、操作可否、勝敗（`won / lost / ended`） |
| `BossView` | bossId、現在HP、最大HP、直前ダメージ |
| `RoundView` | 完了問題数、最大問題数、自分の割当、お手本計画、伴奏計画、入力開始・終了時刻、BPM、正解リズムの単位上の開始・長さ・休符、入力中のバー表示可否 |
| `PlayerView` | playerId、表示名、図形（`avatarShape`）、接続状態、その問の対象/除外、次問参加待ち、参加可能な問題番号、自分の100点満点得点、総スコア、送信・受付状態 |
| `InputView` | 押しているか、受付中か、記録音数。押下の光は通信応答を待たず反映 |
| `TimingView` | 現在の推定時刻、フェーズの開始・終了、同期の品質、音声の準備状態 |
| `DiagnosticsView` | RTT、同期誤差の推定、提出期限、受信状況、除外理由、アダプターエラー |

状態は読み取り専用とし、Svelteの状態オブジェクトをそのままサーバーの正本にしない。UIの毎フレーム描画は、受け取った時刻と表示用時計から補間する。毎フレームの購読更新やWebSocket送信を前提にしない。

`RoundView`は自分に割り当てられた正解リズムを入力中も提供する。バーの幅や座標はUIが計算し、譜面生成・採点は行わない。仮UIもこのデータでリズムバーを表示する。

## 3 意味を持つイベント

イベントは`eventId / battleId / roundId / epoch / revision / occurredAt`を持つ。表示層で消費済みIDを管理でき、同じ攻撃を再接続時に重複再生しない。

| イベント | 内容 | UIの利用例 |
|---|---|---|
| `RoundPrepared` | 割当と時刻の準備 | お題を表示 |
| `RoundScheduled` | 全員が使う確定時刻表 | 拍やターン表示 |
| `AttemptAccepted` | 提出を受付 | 送信済み表示 |
| `NoteJudged` | 直前の入力1つ分の判定（`perfect / close / miss`）、入力順、時刻。演奏中だけ出し、再接続では再生しない | プレイヤーの外枠を緑・黄・赤で光らせる |
| `PlayerExcluded` | 現在の問題から除外 | 接続状態表示 |
| `RoundResolved` | 対象者、個人得点、判定回数（perfect / close / miss / extra）、合計得点、分母、ダメージ、HP前後 | 全員の攻撃演出と外枠の判定要約 |
| `BattleWon / BattleLost` | 確定した勝敗 | 勝敗画面 |
| `BattleEnded` | 全員切断またはホスト切断による終了。理由は`all_players_disconnected`または`host_disconnected` | 戦闘終了の表示 |
| `RuntimeFault` | 音声・同期などの実行異常 | 復旧操作の案内 |

`NoteJudged`は同じ提出内容の再送では出さず、入力列が増えたときだけ1件出す。ホストは`includedInRound`と`connection`を見て、対象外・切断中の人には判定色とビームを出さない。全員の提出が揃っても、演奏枠の終了前にラウンドを確定しない。押下ごとの提出で早期確定しないことを、UIの判定表示より先に確認する。判定はサーバーが採点した結果から取る。演奏中の系列対応は後の入力で変わり得るため、この色は暫定とし、確定得点・確定要約は`RoundResolved`を正とする。

`battle_won / battle_lost`は勝敗の正、`battle_ended`は終了理由の正、`runtime_fault`は実行異常の表示に使う。受信できない場合だけHPとフェーズから補い、補ったことを診断に残す。`player_excluded`は当問の対象外表示に使う。

HP変更は`RoundResolved`を作る前にサーバー側で完了させる。UIが再生完了を返さなくても正本は変わらない。演出を飛ばしたUI、動きを抑えたUI、仮UIでも同じ結果になる。

復帰時はまず最新snapshotを適用する。過去の演出イベントを無条件にすべて再生しない。進行中の演出が必要なら、対象時刻に追いついた表示にする。

## 4 基本データ

| 型 | 主なフィールドと不変条件 |
|---|---|
| `BattleConfigSnapshot` | 設定の版・hash、最大人数、問題数、採点・ダメージ・割当・難易度方針。開始後不変 |
| `Pattern` | 正規化した読み、単位上の開始・長さ、演奏枠。秒や画面座標を持たない |
| `Assignment` | assignmentId、playerId、questionId、patternId、お手本の区間 |
| `AvatarShape` | `square / triangle / circle`。参加時に選び、戦闘中は変えない。色は役割固定で持たない |
| `RoundPlan` | roundId、epoch、対象者、割当一覧、テンポ、時刻表、伴奏計画、設定版 |
| `AccompanimentPlan` | 小節数、拍子、拍イベント（拍位置と`accent / weak / countIn`）、発音開始の基準時刻。音色・波形・音量・ファイルを持たない |
| `InputEdge` | sequence、press/release/cancel、端末単調時刻、入力所有者、時刻取得品質 |
| `RoundAttempt` | attemptId、roundId、epoch、assignmentId、clockModelId、連続した入力列、最終sequence |
| `ClockModel` | 端末時刻→サーバー時刻の変換、採用標本、推定不確かさ、有効期間 |
| `RoundResult` | resultId、対象者と除外者、個人得点、判定回数、合計・分母、正確なダメージ、HP前後、確定時刻 |
| `BattleOutcome` | `won / lost / ended`。`ended`は全員切断・ホスト切断。HPやフェーズからUIが推測しない |
| `totalScore` | 対象として参加した各ラウンドの100点満点得点の合計。途中参加・除外のラウンドは加算しない。再接続で不変 |

転送用時刻は単位をフィールド名で区別する。`clientMonoMs / serverMonoMs / audioSeconds / offsetMs`を混同しない。表示時刻や記録日時以外に`Date.now()`を採点時計として使わない。

## 5 通信

### 接続と権限

ホストだけが部屋の作成・戦闘開始を行う。参加用コードを知っているだけでホスト権限を得ない。ホスト資格と参加者資格はサーバーが発行・検証し、送信本文の`role`や`playerId`を信用しない。

参加URLに管理資格を含めない。資格値をログや設計書へ出さない。最大8人の判定はサーバーが行う。

`JoinRoomMessage.displayName` はサーバーで NFKC 正規化 → trim → 1〜12コードポイントを確認する。制御文字・改行・双方向制御文字（`U+202A`〜`U+202E`・`U+2066`〜`U+2069`）・空白のみは `INVALID_NAME` で拒否する。同名は許可し、`PlayerView.displayName` は未設定なら null。表示はUI側の通常エスケープに任せ、`{@html}` を使わない。

`JoinRoomMessage.avatarShape` は`square / triangle / circle`のいずれかを必須にし、それ以外は`INVALID_AVATAR`で拒否する。`PlayerView.avatarShape`として全員へ配信し、再接続後も同じ値を返す。図形は見た目だけの情報で、採点・席・権限に影響させない。

部屋コードは起動設定`ROOM_CODE`で固定できる。`/join/:code`のコードが現在の部屋と一致しないときは`ROOM_NOT_FOUND`を返し、部屋を作らない。紙のQRはこの固定コードのURLを指し、ホスト画面にはQRもコードも出さない。

### メッセージ

すべてに`protocolVersion / messageId / connectionSessionId`を付ける。戦闘中の操作には`battleId / roundId / epoch`を付け、旧戦闘・旧問題・再スケジュール前のメッセージを拒否する。

| 向き | メッセージ |
|---|---|
| client→server | CreateRoom、JoinRoom、Ready、StartBattle、ClockProbe、RoundPlanReady、SubmitAttempt、LeaveRoom |
| host→server | AudioReady、AudioPlanReady、RuntimeFault |
| server→client | Joined、RoomSnapshot、ClockReply、RoundPlan、ScheduleCommitted、AttemptAck、NoteJudged、RoundResolved、BattleEnded、Error |

生の入力を受け取り、サーバーが得点を計算する。クライアントから送られた`score=100`を正本にしない。長さ、型、有限数、メッセージサイズ、入力件数、sequence、ID、権限、フェーズを実行時に検証する。

`SubmitAttempt`は演奏終了後に入力列をまとめて送る。当面は各押下をホストへ逐次転送する必要がない。受付通知が来るまで、同じ`attemptId`と同じ内容で再送できる。サーバーは同一提出を一度だけ採用し、重複は同じ受付結果を返す。確定後の再送で二重攻撃しない。

各参加者が提出済みになるか収集期限に達したら集計する。期限は入力終了時刻と通信回収用の猶予を分ける。通信が遅いからといって正解時刻を遅らせない。猶予・再送間隔・心拍の値は技術的な調整値として障害試験で確定し、ゲームの20問上限と混ぜない。

確定前の同一attemptの内容変更は別の再送として認めない。欠けた伝送はメッセージ再送で回復させる。提出が未着の接続中参加者は`pending`として可視化し、切断と区別する。期限満了時の未着は空演奏として0点とし、接続中のまま人数から除外して得点を有利にしない。切断イベントが先に確定した参加者は除外が優先される。

クライアント入力を使う方式は厳密な不正防止を保証しない。今回は展示用の協力プレイとして、他人の提出のなりすまし・不正形式・二重反映を防ぐ。競技ランキング向けの検証は別要件とする。

## 6 共有スピーカーと端末入力の同期

### 時計の役割

1. サーバーの単調時計: 部屋と戦闘の時刻表の正本。
2. ホストの単調時計: サーバー時刻をブラウザーの音声時刻へ橋渡しする。
3. ホストのAudioContext時計: お手本と伴奏を予約する。
4. 参加者の単調時計: 押下・解放の発生時刻を記録する。

ホストや参加者の`performance.now()`同士を直接引き算しない。端末をまたぐ対応関係を推定する。

### 往復標本

端末送信`t1`、サーバー受信`t2`、サーバー送信`t3`、端末受信`t4`を記録する。単純なオフセット推定は次の形になる。

```text
serverMinusClient = ((t2 − t1) + (t3 − t4)) / 2
networkRtt = (t4 − t1) − (t3 − t2)
estimatedServerTime = clientTime + serverMinusClient
```

複数標本から低RTTの標本群を選び、外れ値を除いて推定する。携帯回線の上下非対称性はこの式だけでは消せない。RTTが小さいことを同期誤差0の証拠にせず、不確かさとばらつきも表示する。

再同期は問題間に行い、同じ演奏の途中で変換式を飛び替えない。問題開始前に`clockModelId`を固定して両端へ保持する。長期のドリフト補正は問題間で更新する。時計やタブ状態に異常が出た記録は診断情報を付け、実機試験で許容範囲を評価する。

### 将来時刻への予約

1. サーバーが問題、対象者、お手本と入力の時刻表を準備する。
2. ホストが音声を有効化し、対象者が準備完了・同期状態を返す。
3. 十分先の時刻を持つ`RoundPlan`を送る。ホストから予約可能であることの確認を得て`ScheduleCommitted`で確定する。
4. ホストはサーバー時刻をローカル時計へ変換し、AudioContextへ発音を先行予約する。
5. 参加者は同じ時刻表で入力を記録する。開始通知が届いた瞬間を入力開始時刻にしない。

確定通知が予定開始に間に合わない、ホストの音声が予約できない場合は、そのepochを実行しない。新しいepoch・将来時刻で再準備する。古い予約は取消し、遅れた端末だけ別の時刻で始めない。実行中のホスト音声停止は正常な採点結果と区別する実行異常として扱う。

`AudioPlanReady`は音声準備と予約可否の確認であり、未確定の音を先に鳴らす許可ではない。ホストはcommitを期限内に受けてから発音を予約する。通信先すべてへcommitが同時に届く保証は置かず、遅着・未着を検出して当該epochを無効化する。予約された音が途中で止められない機器異常を、参加者の演奏ミスや通常の敗北へ変換しない。

### 実際の音声出力と入力

利用可能なら`getOutputTimestamp()`の音声時刻・performance時刻対応を使い、実際に出力される予定時刻へ合わせる。出力遅延推定を二重に加算しない。機能未対応・推定が不安定な機器では、診断表示と実測による確認を必要とする。APIだけでスピーカーから耳までの全遅延を測れるとは扱わない。

入力はハンドラー内で直ちに記録し、通信や描画の完了を待たない。ブラウザーイベント時刻の基準を確認して単調時計へ正規化する。基準が合わない場合の代替取得は品質情報として区別する。`click`で採点せず、押下と解放を別々に捕捉する。

サーバーは保存済みClockModelから入力時刻を変換し、共通の入力開始時刻に対する相対時刻と保持時間を求めて採点する。ネットワーク受信時刻では採点しない。50msの判定を維持したまま遊べるかは、実機の残差と手動試遊で確認する。

### 伴奏の境界

`AudioOutputPort`は`prepare / schedule / stop / readiness`を持ち、`AccompanimentPlan`を音声時計の絶対時刻へ予約する。実装は`AccompanimentRenderer`に分ける。

- 論理層は拍グリッドと役割（`accent / weak / countIn`）だけを渡す。音色名、周波数、波形、音量、音源パスをdomain・application・protocolへ入れない。
- 実行環境の`soundMap`が役割IDを合成音または音源ファイルへ対応させる。既定は合成キック。戦闘中は入力・集計・問題間も同一の拍グリッドを継続し、お手本も同じ絶対音声時計へ予約する。`schedule_committed`だけで各問題を一度予約し、`round_scheduled`との二重予約をしない。
- 音源へ差し替えるときは`soundMap`または`AccompanimentRenderer`の実装を起動処理で入れ替える。`GameClient`・`RoundPlan`・採点・UIの型は変えない。
- 差し替え後も、拍の時刻と強弱の並びは`AccompanimentPlan`が正本。レンダラーの都合で拍位置を変えない。
- 予約失敗・停止は実行異常として診断に残し、採点結果を書き換えない。

## 7 入力アダプター

- 1人につき同時に保持できる入力は1つ。pointerIdまたはキーを所有者として重複押下を除く。
- キーリピート、重複解放、別指からの解放を除く。
- pointer captureとウィンドウ側の解放検出で、ボタン外の解放を拾う。
- `pointercancel / blur / visibilitychange`で保持状態を解除し、キャンセル記録を残す。
- 通常の解放と強制解除を区別し、キャンセルから都合のよい正解入力を作らない。
- 入力枠の終了時に開いた保持は枠末尾で切り、保持状態を必ず解除する。
- お手本中の入力は採点に入れない。終了後に遅着したイベントは発生時刻とepochで検証する。
- 端末は`inputWindow.startsAtServerMonoMs`を時計モデルで端末時刻へ変換し、その値を押下時刻の基準にする。最初の押下を0msにしない。時計モデルが無い場合だけ、`perform`へ変わった端末時刻を仮基準とし、診断に残す。
- `press / release / cancelInput`でローカルの保持と音数を更新し、解放時に累積の音列を`submitAttempt`へ渡す。押下ごとに共有画面へ送るのは`NoteJudged`の判定だけで、入力列は送らない。
- `submit_attempt`は`perform`のときだけ受理する。提出を理由にフェーズを`perform`へ変えない。演奏枠外・負の長さ・過大な入力は拒否する。

当面、入力による音声出力は接続しない。`InputFeedbackPort`は押下表示を即座に更新し、将来のホスト発音アダプターとは独立させる。

## 8 接続障害と再取得

心拍・接続終了から得たサーバーの接続イベントを、部屋ごとの単一処理列に流す。ラウンドの締切・提出・切断・結果確定も同じ列で順序を決める。

復帰時は資格確認後にsnapshotを取り直し、過去の確定を再実行しない。既存playerIdを再認証し、同じ人を二重登録しない。復帰した問題には戻さず、`pendingNextRound`として次の問題の準備に向けて同期する。次の問題の対象者を確定するときに参加可能状態を確認する。新しい接続セッションから古い提出を再採用しない。

新規の途中参加者にも`pendingNextRound / eligibleFromRound`を設定し、現在の問題へは加えない。最大8人を守り、次問の準備・同期が整った人を対象者へ加える。復帰と新規で同じ参加待ち契約を使い、IDの発行・認証だけを分ける。

接続参加者が全員切断したら、サーバーが`BattleEnded(reason=all_players_disconnected)`を一度だけ確定する。進行中の未確定集計と予定を取消し、ホストへ音声停止を通知する。終了後は提出・遅着・復帰・新規参加によってHPや進行を変えない。全員切断で終了した戦闘は復帰待ちにしない。

ホストの切断も同じ単一処理列で扱い、`BattleEnded(reason=host_disconnected)`を一度だけ確定する。参加者が残っていても戦闘を続けない。音声の正本と予約時刻の橋渡しが失われるため、ホストの引き継ぎはしない。未確定ラウンドは集計せず、確定済みHPを巻き戻さない。終了後は復帰・再接続で再開せず、新しい部屋を作り直す。両方の理由を診断で区別する。

サーバー再起動ではメモリ内の部屋は失われる。永続復元を実装済みと扱わず、仮UIでセッション消失を表示する。ログにはroomId、roundId、messageId、結果版、数値の診断情報を残せるが、接続資格や秘密値を含めない。
