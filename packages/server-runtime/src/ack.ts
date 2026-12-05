/** 提出の受付ACK。同じattemptIdの再送には同じ内容を返す。 */
export interface AttemptAck {
  readonly attemptId: string;
  readonly receivedRevision: number;
  readonly status: "accepted" | "duplicate";
}
