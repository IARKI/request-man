import { useState, type ReactNode } from "react";
import Dialog from "../Dialog";

const P = ({ children }: { children: ReactNode }) => <p className="mb-3 leading-relaxed text-muted">{children}</p>;
const B = ({ children }: { children: ReactNode }) => <b className="text-fg">{children}</b>;
const C = ({ children }: { children: ReactNode }) => <code className="rounded bg-bg px-1 py-0.5 font-mono text-[11px] text-info">{children}</code>;
const H = ({ children }: { children: ReactNode }) => <h4 className="mt-4 mb-1.5 text-xs font-semibold text-fg">{children}</h4>;
const Ul = ({ children }: { children: ReactNode }) => <ul className="mb-3 list-disc space-y-1.5 pl-5 text-muted">{children}</ul>;
const Ol = ({ children }: { children: ReactNode }) => <ol className="mb-3 list-decimal space-y-1.5 pl-5 text-muted">{children}</ol>;
const Tag = ({ color, children }: { color: string; children: ReactNode }) => (
  <span className="mr-1 rounded px-1.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase" style={{ background: `${color}22`, color }}>
    {children}
  </span>
);
const Note = ({ children }: { children: ReactNode }) => <div className="mb-3 rounded-lg border border-accent/30 bg-accent/10 px-3 py-2 leading-relaxed text-fg">{children}</div>;
const Row = ({ a, b }: { a: ReactNode; b: ReactNode }) => (
  <tr className="border-t border-raised align-top">
    <td className="py-1.5 pr-3 whitespace-nowrap">{a}</td>
    <td className="py-1.5 text-muted">{b}</td>
  </tr>
);

const PAGES: { id: string; title: string; body: () => ReactNode }[] = [
  {
    id: "start",
    title: "What is a flow?",
    body: () => (
      <>
        <P>A flow is a small diagram that sends requests one after another and decides what to do next based on each answer.</P>
        <P>Typical uses:</P>
        <Ul>
          <li>Sign in, then send the token with other requests.</li>
          <li>Get a new token when the old one is gone or has expired.</li>
          <li>Check a response and take a different path when something is wrong.</li>
        </Ul>
        <H>The parts</H>
        <Ul>
          <li>
            <B>Start</B>: where the flow begins.
          </li>
          <li>
            <B>Blocks</B>: the steps. There are four kinds: Request, Decision, Set variable and Final.
          </li>
          <li>
            <B>Lines</B>: they join a block’s output to the next block. The flow follows them from Start to a Final block.
          </li>
        </Ul>
        <Note>
          Press <B>▶ Run</B> at the top of the editor to try a flow. It sends real requests using the environments selected at the top of the app. The Run panel shows what each block did.
        </Note>
      </>
    ),
  },
  {
    id: "quick",
    title: "Quick start: sign in, then use the token",
    body: () => (
      <>
        <P>The most common job. You will need two saved requests: a login request and one that needs the token.</P>
        <Ol>
          <li>
            Open the Flows tab and press <B>+</B> to create a flow.
          </li>
          <li>
            Click <B>+ Request</B> and pick your login request. It joins Start automatically. Its <B>Name</B> in the block settings is the step name, for example <C>login</C>.
          </li>
          <li>
            Click <B>+ Set variable</B>. Name the variable <C>token</C> and give it the value <C>{"{{steps.login.body.data.token}}"}</C>. That reads <C>data.token</C> from the login response.
          </li>
          <li>
            Click <B>+ Request</B> again and pick the request that needs the token. In that saved request, use <C>{"{{token}}"}</C>, for example in an Authorization header.
          </li>
          <li>
            Click <B>+ Final</B> and choose Success. Press <B>▶ Run</B>.
          </li>
        </Ol>
        <P>
          Each new block attaches to the block you had selected. If a block ends up in the wrong place, you can connect or disconnect it by hand (see <B>Connections</B>).
        </P>
        <Note>
          You can skip the Set variable block and put <C>{"{{steps.login.body.data.token}}"}</C> straight into the next request. Set variable just gives the value a short name and can keep it for later.
        </Note>
        <H>Make a request run the flow automatically</H>
        <P>
          Open the request that needs the token and use its <B>Flow</B> tab to choose this flow. Now the flow runs every time before that request is sent, so you never sign in by hand. You can also run it only once after the app starts, or only when a variable such as <C>token</C> is empty.
        </P>
      </>
    ),
  },
  {
    id: "blocks",
    title: "The blocks",
    body: () => (
      <>
        <H>
          <Tag color="#60a5fa">Request</Tag> Send a saved request
        </H>
        <P>
          Sends one of your saved requests, scripts included. It has two exits: <B>Done</B> when any response came back (even a 500), and <B>Failed</B> when nothing came back, for example no network or a bad URL. If Failed is not connected, a failure stops the run.
        </P>
        <Ul>
          <li>
            <B>Name</B>: letters, numbers, <C>_</C> and <C>-</C> only. Later blocks use it to read this response. Each name must be unique.
          </li>
          <li>
            <B>Environments</B>: use the ones selected at the top, or choose others for this step.
          </li>
          <li>
            <B>Run this request’s own flow first</B>: also runs the flow attached to that request. Off by default.
          </li>
        </Ul>

        <H>
          <Tag color="#fbbf24">Decision</Tag> Choose a path
        </H>
        <P>
          Checks the response and picks where to go. Branches are tried from the top and the <B>first one that matches</B> is taken. If none match, the flow follows <B>Else</B>.
        </P>
        <Ul>
          <li>
            Each branch has one or more conditions. Choose whether <B>all</B> or <B>any</B> of them must be true.
          </li>
          <li>
            You can check the status code, a field in the body, a header, the response time, a variable, or a JavaScript expression.
          </li>
          <li>
            A check reads the request that ran just before, unless you pick another step in the drop-down.
          </li>
        </Ul>
        <P>Example: Branch 1 “Signed in” checks that the status equals 200. Else leads to a Failure block.</P>

        <H>
          <Tag color="#22d3ee">Set variable</Tag> Remember a value
        </H>
        <P>
          Sets one or more variables, then continues through <B>Next</B>. Values can use <C>{"{{variables}}"}</C> and <C>{"{{steps.name.…}}"}</C>. Every block after it can use the variables as <C>{"{{name}}"}</C>. See <B>Saving variables</B> for where they are kept.
        </P>

        <H>
          <Tag color="#4ade80">Success</Tag>
          <Tag color="#f87171">Failure</Tag> End the flow
        </H>
        <P>
          Every path should end in one of these. You can add a message and output variables. When a request runs this flow first, it carries on after a Success. After a Failure it stops or carries on anyway, depending on that request’s setting.
        </P>
      </>
    ),
  },
  {
    id: "refs",
    title: "Using earlier responses",
    body: () => (
      <>
        <P>
          Put a reference in double braces in any value field of a Set variable, Final or Decision block, or in a saved request the flow sends. The flow fills it in when it runs.
        </P>
        <Note>
          Type <C>{"{{"}</C> and the editor suggests your steps, then their fields, then variables set by other blocks. A reference turns <span className="text-info">blue</span> when it can be filled in and <span className="text-danger">red</span> when the step does not exist.
        </Note>
        <table className="mb-3 w-full text-left">
          <tbody>
            <Row a={<C>{"{{steps.login.status}}"}</C>} b="The status code, such as 200." />
            <Row a={<C>{"{{steps.login.ok}}"}</C>} b="true for any 2xx status." />
            <Row a={<C>{"{{steps.login.body.data.token}}"}</C>} b="A field of a JSON body. Use dots for nesting and a number for list items: items.0.id." />
            <Row a={<C>{"{{steps.login.body}}"}</C>} b="The whole body as text." />
            <Row a={<C>{"{{steps.login.header.x-request-id}}"}</C>} b="A response header. The name is not case sensitive." />
            <Row a={<C>{"{{steps.login.time}}"}</C>} b="How long the request took, in milliseconds." />
            <Row a={<C>{"{{prev.body.id}}"}</C>} b="The same, for whichever request ran just before." />
          </tbody>
        </table>
        <H>Good to know</H>
        <Ul>
          <li>The step must have run before the block that reads it. The Problems panel warns when that is not guaranteed.</li>
          <li>
            A body field only works when the response is JSON. If the path is not found, the text <C>{"{{…}}"}</C> stays as typed.
          </li>
          <li>Decision blocks do not need braces: pick “Body field” and choose the step from the drop-down.</li>
        </Ul>
      </>
    ),
  },
  {
    id: "save",
    title: "Saving variables",
    body: () => (
      <>
        <P>Set variable and Final blocks have two options that decide how long the variables last.</P>
        <H>Set environment variable (on by default)</H>
        <P>The variables are written into an environment, so they are kept on disk and are still there after you restart the app. Each variable is saved on its own:</P>
        <Ol>
          <li>If one or more selected environments already have a variable with that name, the last of them (the highest priority) is updated.</li>
          <li>If none has it, the variable is added to the last selected environment.</li>
          <li>If no environment is selected, nothing is saved.</li>
        </Ol>
        <P>
          Under each variable the editor shows the environment it would go to right now. Click the <B>ⓘ</B> next to it for the same explanation.
        </P>
        <H>Keep as variables until the app closes (on by default)</H>
        <P>
          The values are also kept in memory, just like variables set by scripts. Every later request, script and flow can use them until you quit the app, and nothing is saved to disk. They take priority over an environment variable with the same name.
        </P>
        <P>
          <B>Variables saved into an environment are not kept this way.</B> They are read from their environment, so when you switch environments they switch too. This option only applies to variables that are not saved to an environment, for example when none is selected.
        </P>
        <H>A value that has no value</H>
        <P>
          If a variable’s value uses a reference that cannot be filled in, for example <C>{"{{steps.login.body.token}}"}</C> when the login request did not run on this path, the variable is <B>not set</B> and keeps its old value. The Run panel says which reference had no value. This protects a good value from being replaced by the reference text.
        </P>
        <H>Neither option</H>
        <P>Only the rest of the current run sees the variables.</P>
      </>
    ),
  },
  {
    id: "connect",
    title: "Connections",
    body: () => (
      <>
        <H>Adding blocks</H>
        <P>A new block attaches to the first open exit of the block you have selected, or to Start if nothing is selected. So you can build a flow by clicking the buttons one after another.</P>
        <H>Connecting by hand</H>
        <Ul>
          <li>Drag from a dot on the right edge of a block to another block. Hollow, pulsing dots are not connected yet.</li>
          <li>Or select a block and open <B>Connections</B> (the link icon in its settings) to choose where each exit goes from a list.</li>
        </Ul>
        <H>Removing a connection</H>
        <Ul>
          <li>
            Click or right-click the line and choose <B>Remove connection</B>.
          </li>
          <li>Select the line and press Delete.</li>
          <li>
            In <B>Connections</B>, press the trash button next to the exit.
          </li>
        </Ul>
        <H>Rules</H>
        <Ul>
          <li>Loops are not supported: a flow cannot lead back to a block it already passed.</li>
          <li>A run stops after 100 blocks.</li>
          <li>Block names use only letters, numbers, <C>_</C> and <C>-</C>.</li>
        </Ul>
      </>
    ),
  },
  {
    id: "fix",
    title: "Troubleshooting",
    body: () => (
      <>
        <H>The flow will not run</H>
        <P>
          Open the <B>Problems</B> panel (or click the error count at the top right). It lists what must be fixed, such as an exit that is not connected, a missing Final block or an invalid name. Click a problem to jump to its block.
        </P>
        <H>A reference is red or is sent as typed</H>
        <Ul>
          <li>Check that the step name matches the Request block’s name exactly.</li>
          <li>Check that the request runs before the block that reads it.</li>
          <li>
            Check that the response is JSON and that the path exists. Open the Run panel and expand the request to see the body it received.
          </li>
        </Ul>
        <H>A variable is not saved in my environment</H>
        <P>Select an environment at the top of the app first, and make sure “Set environment variable” is on in the block.</P>
        <H>A request sends the old token</H>
        <P>
          Check the request’s Flow tab. If it runs the flow only once after the app starts, a changed token is not fetched again. Choose “Only when a variable has no value”, or run it every time.
        </P>
        <H>Sharing a flow</H>
        <P>
          <B>Export</B> saves a flow together with the saved requests it uses. Importing it elsewhere creates fresh copies with everything reconnected.
        </P>
      </>
    ),
  },
];

/** Help for flows: a list of topics on the left, the chosen one on the right. */
export default function FlowDocs({ onClose }: { onClose: () => void }) {
  const [page, setPage] = useState(PAGES[0].id);
  const current = PAGES.find((p) => p.id === page) ?? PAGES[0];
  return (
    <Dialog label="Flow documentation" onClose={onClose} width={820}>
      <div className="flex h-[70vh] flex-col">
        <div className="flex shrink-0 items-center justify-between border-b border-raised px-5 py-3">
          <h2 className="text-base font-semibold">Flow documentation</h2>
          <button aria-label="Close" onClick={onClose} className="h-7 w-7 rounded text-muted hover:bg-raised">
            ×
          </button>
        </div>
        <div className="flex min-h-0 flex-1">
          <nav aria-label="Topics" className="w-52 shrink-0 overflow-y-auto border-r border-raised p-2">
            {PAGES.map((p) => (
              <button key={p.id} onClick={() => setPage(p.id)} aria-current={p.id === page ? "page" : undefined} className={`block w-full rounded-lg px-3 py-2 text-left text-xs ${p.id === page ? "bg-raised font-semibold text-fg" : "text-muted hover:bg-raised/60"}`}>
                {p.title}
              </button>
            ))}
          </nav>
          <div className="min-w-0 flex-1 overflow-y-auto overscroll-contain px-6 py-4 text-xs" tabIndex={0} aria-label={current.title}>
            <h3 className="mb-3 text-base font-semibold">{current.title}</h3>
            {current.body()}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
