/**
 * The journey file format. `npm run build` writes this to schema/journey.schema.json, and the
 * authoring MCP server reuses the same definitions as its tool inputs.
 */
type Schema = Record<string, unknown>

const ref = (name: string): Schema => ({ $ref: `#/definitions/${name}` })
const string = (description: string, extra: Schema = {}): Schema => ({ type: 'string', description, ...extra })
const object = (properties: Schema, extra: Schema = {}): Schema => ({
  type: 'object',
  properties,
  additionalProperties: false,
  ...extra,
})
const list = (name: string, description: string): Schema => ({ type: 'array', items: ref(name), description })
const mapOf = (value: Schema, description: string): Schema => ({
  type: 'object',
  additionalProperties: value,
  description,
})
const oneOfKeys = (...keys: string[]): Schema => ({ oneOf: keys.map((key) => ({ required: [key] })) })

const scalar: Schema = { type: ['string', 'number', 'boolean', 'null'] }
const text: Schema = { type: ['string', 'number'] }
const variableName: Schema = { propertyNames: { pattern: '^[A-Za-z_][A-Za-z0-9_]*$' } }

const LOCATORS = ['role', 'label', 'testId', 'text', 'css']
const target: Schema = {
  role: string('ARIA role, for example button, link or heading. Preferred, together with `name`.'),
  name: string('Accessible name. Only used together with `role`.'),
  label: string('Text of the form label that belongs to the field.'),
  testId: string('Value of the data-testid attribute.'),
  text: string('Visible text of the element.'),
  css: string('CSS selector. Last resort, because it breaks when the markup changes.'),
  exact: { type: 'boolean', description: 'Match name, label or text exactly instead of as a substring.' },
  hasText: string('Keep only matches that contain this text, for example one product card out of many.'),
  nth: { type: 'integer', description: 'Which match to use when there are several. 0 is the first, -1 the last.' },
  within: { ...ref('target'), description: 'Narrow down to this target inside the element matched above.' },
}
const targetWith = (properties: Schema, required: string[] = []): Schema =>
  object({ ...target, ...properties }, { ...oneOfKeys(...LOCATORS), required })

const textMatcher: Schema = {
  equals: { ...text, description: 'The whole value, ignoring extra whitespace.' },
  contains: { ...text, description: 'Part of the value.' },
  matches: string('Regular expression.'),
}

const within = string('How long to keep retrying until this passes, for example 500ms, 10s or 1m.', {
  pattern: '^\\d+(ms|s|m)$',
})

const toolCall: Schema = {
  connector: string('Name of an entry in `connectors`.'),
  tool: string('MCP tool to call.'),
  args: { type: 'object', description: 'Arguments for the tool. May use ${...} variables.' },
}

const page: Schema = {
  type: 'boolean',
  description:
    'This server drives the page instead of the built-in Playwright MCP, and speaks the same tools. `do`, page checks and captures then go through it.',
}

const step = (extra: Schema = {}): Schema =>
  object(
    {
      name: string('Plain-language description. It is the line shown in the report.', { minLength: 1 }),
      description: string(
        'What this step proves, and anything that helps explain a failure. Shown when the step fails and in the progress panel.',
      ),
      ...extra,
      do: list('action', 'UI actions, in order.'),
      expect: object({
        ui: list('uiCheck', 'What the page should show.'),
        backend: list('backendCheck', 'What the system behind the page should look like.'),
      }),
      capture: {
        ...mapOf(ref('capture'), 'Values to read from the page, for use as ${captured.name} afterwards.'),
        ...variableName,
      },
    },
    { required: ['name'] },
  )

export const definitions: Record<string, Schema> = {
  target: targetWith({}),
  action: object(
    {
      goto: string('Path or URL to open.'),
      click: ref('target'),
      fill: targetWith({ value: text }, ['value']),
      select: targetWith({ value: { ...text, description: 'Option value or label.' } }, ['value']),
      press: object({ ...target, key: string('Key to press, for example Enter or Control+A.') }, { required: ['key'] }),
      mcp: {
        ...ref('toolCall'),
        description:
          'Call a tool of the page connector directly, for an action that has no short form, such as browser_hover.',
      },
    },
    { minProperties: 1, maxProperties: 1, description: 'One UI action.' },
  ),
  uiCheck: object(
    {
      visible: { ...ref('target'), description: 'At least one match is visible.' },
      hidden: { ...ref('target'), description: 'No match is visible.' },
      text: { ...targetWith(textMatcher), description: 'Text of the one element matched.' },
      count: {
        ...targetWith({
          equals: { type: 'integer', minimum: 0 },
          min: { type: 'integer', minimum: 0 },
          max: { type: 'integer', minimum: 0 },
        }),
        description: 'Number of visible matches.',
      },
      url: {
        ...object(textMatcher, { minProperties: 1 }),
        description: 'The current URL. `equals` with a leading slash compares the path and query only.',
      },
      response: {
        ...object(
          {
            method: {
              enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
              description: 'The request method. Any, when left out.',
            },
            url: {
              oneOf: [
                string('Path of the request, such as /api/checkout. Compares the path only, without the query.'),
                object(textMatcher, { minProperties: 1 }),
              ],
              description:
                'Which request. A path compares the path only; `equals`, `contains` or `matches` work like the `url` check.',
            },
            status: {
              ...ref('matcher'),
              description: 'The status code, such as 201, or a matcher such as { lt: 400 }.',
            },
            body: {
              ...mapOf(
                ref('matcher'),
                'Paths in the body, parsed when it is JSON, and what each must hold, as in a backend check.',
              ),
            },
          },
          { required: ['url'] },
        ),
        description:
          'A response to a request that the page made during this step, such as the POST sent by a click. Passes when any matching response fits.',
      },
      mcp: {
        ...ref('toolCall'),
        description:
          'Call a tool of the page connector directly. Passes when the tool succeeds, for example browser_verify_value.',
      },
      within: { ...within, description: `${within.description} Default 5s.` },
    },
    oneOfKeys('visible', 'hidden', 'text', 'count', 'url', 'response', 'mcp'),
  ),
  capture: object(
    {
      from: { enum: ['url', 'text', 'value', 'attribute', 'mcp'], description: 'Where to read the value.' },
      target: ref('target'),
      call: {
        ...ref('toolCall'),
        description: 'When `from` is mcp: the tool of the page connector to read it from, such as browser_evaluate.',
      },
      attribute: string('Attribute name, when `from` is attribute.'),
      regex: string('Keep only the first group of this regular expression, or the whole match without a group.'),
    },
    { required: ['from'] },
  ),
  matcher: {
    anyOf: [
      scalar,
      object(
        {
          equals: { description: 'Same value. Numbers and numeric text such as 12 and "12" are equal.' },
          contains: { ...scalar, description: 'Text contains this, or a list has this item.' },
          matches: string('Regular expression.'),
          count: { type: 'integer', minimum: 0, description: 'Length of a list.' },
          exists: { const: true, description: 'Present and not null.' },
          absent: { const: true, description: 'Missing or null.' },
          gt: { ...text, description: 'Greater than.' },
          lt: { ...text, description: 'Less than.' },
        },
        { minProperties: 1 },
      ),
    ],
  },
  toolCall: object(toolCall, { required: ['connector', 'tool'] }),
  backendCheck: object(
    {
      ...toolCall,
      expect: {
        ...mapOf(ref('matcher'), 'Path in the tool result, such as rows[0].status, and what it should be.'),
        minProperties: 1,
      },
      within: { ...within, description: `${within.description} Default: check once.` },
      capture: {
        ...mapOf({ type: 'string' }, 'Values to keep from the result: variable name, then path in the result.'),
        ...variableName,
      },
    },
    { required: ['connector', 'tool', 'expect'] },
  ),
  step: step(),
  // Only these may change data, so `call` does not exist on ordinary steps.
  fixtureStep: step({ call: list('toolCall', 'Tools to call first, for example to add or delete test data.') }),
  connector: {
    anyOf: [
      object(
        {
          mcp: object(
            {
              command: string('Program that starts an MCP server on stdio.'),
              args: { type: 'array', items: { type: 'string' } },
              env: mapOf({ type: 'string' }, 'Environment for the server. Nothing else is passed on.'),
              cwd: string('Folder to start it in. Default: where dejavu runs.'),
            },
            { required: ['command'] },
          ),
          page,
        },
        { required: ['mcp'] },
      ),
      object(
        {
          mcp: object(
            {
              url: string('Streamable HTTP address of an MCP server.'),
              headers: mapOf({ type: 'string' }, 'Headers.'),
            },
            { required: ['url'] },
          ),
          page,
        },
        { required: ['mcp'] },
      ),
      object(
        {
          builtin: {
            const: 'playwright',
            description:
              "Microsoft's Playwright MCP server, which drives the browser for `do`, page checks and captures.",
          },
        },
        { required: ['builtin'] },
      ),
      object(
        {
          builtin: { enum: ['http'], description: 'MCP server that ships with dejavu.' },
          url: string('Base URL of the API.'),
        },
        { required: ['builtin', 'url'] },
      ),
    ],
  },
}

export const journeySchema: Schema = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  title: 'Dejavu journey',
  ...object(
    {
      $schema: { type: 'string' },
      name: string('Name of the flow, shown in reports.', { minLength: 1 }),
      description: string('What this journey proves, and any background. Shown in the progress panel and the report.'),
      baseUrl: string('App under test. Default: baseUrl in dejavu/config.yaml.'),
      connectors: mapOf(
        ref('connector'),
        'MCP servers this journey uses, on top of those in dejavu/config.yaml. One with the same name replaces it.',
      ),
      vars: { ...mapOf(scalar, 'Values made once per run, for example guest+${run.id}@test.local.'), ...variableName },
      setup: list('fixtureStep', 'Runs before the steps.'),
      steps: { ...list('step', 'The journey itself.'), minItems: 1 },
      teardown: list('fixtureStep', 'Runs after the steps, also when one failed.'),
    },
    { required: ['name', 'steps'] },
  ),
  definitions,
}

/** dejavu/config.yaml: what every journey of the app shares, and where things are kept. */
export const configSchema: Schema = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  title: 'Dejavu config',
  ...object({
    $schema: { type: 'string' },
    baseUrl: string('App under test, for example ${env.APP_URL:-http://localhost:3000}.'),
    journeys: string('Folder of the journeys, from this file. Recordings are saved here. Default: journeys.'),
    reportDir: string('Folder for the reports, from this file. Default: report.'),
    connectors: mapOf(
      ref('connector'),
      'MCP servers that every journey may use, for example the browser and the database.',
    ),
    http: object({
      port: { type: 'integer', minimum: 1, description: 'Port of `dejavu mcp --http`. Default: 3333.' },
      tokenFile: string('Where its secret token is kept, from this file. Default: .token.'),
    }),
  }),
  // The config uses only this one. The other definitions describe journeys.
  definitions: { connector: definitions.connector },
}
