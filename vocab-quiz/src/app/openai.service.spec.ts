import { TestBed } from '@angular/core/testing';
import { ConfigurationService } from './configuration.service';
import { OpenAiService } from './openai.service';

const FAKE_KEY = 'fake-key-for-tests';
const MODEL = 'test-vision-model';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('OpenAiService', () => {
  let service: OpenAiService;
  let requests: Request[];
  let respond: () => Response;
  let image: File;

  beforeEach(() => {
    requests = [];
    const fakeFetch: typeof window.fetch = async (input, init) => {
      requests.push(new Request(input, init));
      return respond();
    };
    spyOn(window, 'fetch').and.callFake(fakeFetch);

    TestBed.configureTestingModule({
      providers: [
        {
          provide: ConfigurationService,
          useValue: {
            getApiKey: () => FAKE_KEY,
            getEndpoint: () => 'https://example.invalid/v1',
            getModel: () => MODEL,
          },
        },
      ],
    });
    service = TestBed.inject(OpenAiService);

    // openai v4 copies window.fetch when its module loads, so the spy above comes too late for it.
    // Keep the client that the service really builds, and only replace the fetch it holds.
    const buildClient = Object.getOwnPropertyDescriptor(OpenAiService.prototype, 'openai')!.get!;
    Object.defineProperty(service, 'openai', {
      get: () => {
        const client = buildClient.call(service);
        client.fetch = fakeFetch;
        return client;
      },
    });

    image = new File(['fake image'], 'vocab.png', { type: 'image/png' });
  });

  it('should post the image to /chat/completions and parse the JSON reply', async () => {
    const vocabulary = [{ word: 'cake', definitions: ['pastry', 'dessert'] }];
    respond = () =>
      jsonResponse({
        id: 'chatcmpl-test',
        object: 'chat.completion',
        created: 0,
        model: MODEL,
        choices: [
          {
            index: 0,
            finish_reason: 'stop',
            message: { role: 'assistant', content: JSON.stringify({ vocabulary }) },
          },
        ],
      });

    const result = await service.extractVocabularyFromImage(image);

    expect(result).toEqual({ vocabulary });
    expect(requests.length).toBe(1);
    expect(requests[0].method).toBe('POST');
    expect(requests[0].url).toBe('https://example.invalid/v1/chat/completions');
    expect(requests[0].headers.get('authorization')).toBe(`Bearer ${FAKE_KEY}`);

    const body = await requests[0].json();
    expect(body.model).toBe(MODEL);
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(body.messages[1].content).toContain({
      type: 'image_url',
      image_url: { url: `data:image/png;base64,${btoa('fake image')}` },
    });
  });

  it('should reject with the API message on an HTTP 400 reply', async () => {
    respond = () =>
      jsonResponse(
        { error: { message: 'Unsupported image', type: 'invalid_request_error', param: null, code: null } },
        400
      );

    await expectAsync(service.extractVocabularyFromImage(image)).toBeRejectedWithError(/Unsupported image/);
    expect(requests.length).toBe(1);
  });
});
