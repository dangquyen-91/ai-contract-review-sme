// Unit test cases for REV-04 streamReviewHandler (UTCID01–UTCID06 in the test-case sheet).
const helpers = require('./helpers/reviews');
const { start, stop, readyContract, storedReview, personal, call, ReviewModel, queue } = helpers;

// Queue events of the review queue: tests fire them as the worker would on job progress.
const queueEvents = {};
queue.createQueueEvents = () => ({ on: (name, listener) => { queueEvents[name] = listener; } });
const fireProgress = (reviewId) => queueEvents.progress?.({ jobId: String(reviewId) });

beforeAll(start);
afterAll(stop);

/** Opens the event stream and resolves with the parsed events once the server ends it. */
function stream(user, reviewId, whileOpen) {
  return new Promise((resolve, reject) => {
    const events = [];
    let opened = false;
    call('get', `/reviews/${reviewId}/events`, user)
      .buffer(true)
      .parse((res, done) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          text += chunk;
          if (!opened && whileOpen) {
            opened = true;
            whileOpen();
          }
        });
        res.on('end', () => done(null, text));
      })
      .end((err, res) => {
        if (err) return reject(err);
        if (!String(res.headers['content-type']).startsWith('text/event-stream')) return resolve({ res, events });
        for (const block of String(res.body).split('\n\n')) {
          const event = block.match(/^event: (.+)$/m)?.[1];
          const data = block.match(/^data: (.+)$/m)?.[1];
          if (event) events.push({ event, data: JSON.parse(data) });
        }
        resolve({ res, events });
      });
  });
}

test('UTCID01: a completed review sends its state and the done event, then the stream ends', async () => {
  const ready = await readyContract();
  const review = await storedReview(ready, { status: 'completed' });
  const { res, events } = await stream(ready.space.owner, review.id);
  expect(res.status).toBe(200);
  expect(events.map((e) => e.event)).toEqual(['review', 'done']);
  expect(events[0].data).toMatchObject({ _id: review.id, status: 'completed' });
  expect(events[0].data).not.toHaveProperty('usageRunId');
  expect(events[1].data).toEqual({ status: 'completed' });
});

test('UTCID02: progress of a running review is pushed until it completes', async () => {
  const ready = await readyContract();
  const review = await storedReview(ready, { status: 'running', activeLock: true, currentStage: 'summary' });
  const { events } = await stream(ready.space.owner, review.id, async () => {
    await ReviewModel.updateOne({ _id: review._id }, { $set: { status: 'completed' }, $unset: { activeLock: '', currentStage: '' } });
    fireProgress(review._id);
  });
  expect(events.map((e) => e.event)).toEqual(['review', 'review', 'done']);
  expect(events[0].data).toMatchObject({ status: 'running', currentStage: 'summary' });
  expect(events[1].data.status).toBe('completed');
});

test('UTCID03: a failed review ends the stream with the failed status', async () => {
  const ready = await readyContract();
  const review = await storedReview(ready, { status: 'failed', errorCode: 'AI_OVERLOADED', error: 'AI quá tải' });
  const { events } = await stream(ready.space.owner, review.id);
  expect(events[0].data).toMatchObject({ status: 'failed', errorCode: 'AI_OVERLOADED' });
  expect(events.at(-1)).toEqual({ event: 'done', data: { status: 'failed' } });
});

test('UTCID04: a review deleted while streaming sends an error event and ends the stream', async () => {
  const ready = await readyContract();
  const review = await storedReview(ready, { status: 'running', activeLock: true });
  const { events } = await stream(ready.space.owner, review.id, async () => {
    await ReviewModel.deleteOne({ _id: review._id });
    fireProgress(review._id);
  });
  expect(events.map((e) => e.event)).toEqual(['review', 'error']);
  expect(events[1].data).toEqual({ status: 404, message: 'Không tìm thấy yêu cầu rà soát.' });
});

test('UTCID05: a review of another account is refused before the stream opens', async () => {
  const ready = await readyContract();
  const review = await storedReview(ready, { status: 'completed' });
  const stranger = await personal();
  const { res } = await stream(stranger.owner, review.id);
  expect(res.status).toBe(404);
  expect(JSON.parse(res.body).error.message).toBe('Không tìm thấy yêu cầu rà soát.');
});

test('UTCID06: a request without a token is refused', async () => {
  const ready = await readyContract();
  const review = await storedReview(ready, { status: 'completed' });
  const { res } = await stream(null, review.id);
  expect(res.status).toBe(401);
  expect(JSON.parse(res.body).error.message).toBe('Vui lòng đăng nhập để tiếp tục.');
});
