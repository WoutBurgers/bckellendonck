import type { ReactNode } from 'react'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Color, FontSize, TextStyle } from '@tiptap/extension-text-style'
import TextAlign from '@tiptap/extension-text-align'
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  Italic,
  Link2,
  List,
  ListOrdered,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Underline,
  Undo2,
} from 'lucide-react'
import { cn } from '../../lib/format'

/** Sizes and colours offered in the toolbar. The server accepts exactly these sizes. */
const SIZES = [
  { label: 'Klein', value: '0.875em' },
  { label: 'Normaal', value: '' },
  { label: 'Groot', value: '1.25em' },
  { label: 'Groter', value: '1.5em' },
  { label: 'Heel groot', value: '2em' },
]

/** All colours are readable on a white background. */
const COLORS = [
  { label: 'Standaard (donker)', value: '' },
  { label: 'Blauw', value: '#2c4a7c' },
  { label: 'Rood', value: '#b23a32' },
  { label: 'Groen', value: '#2f7a6d' },
  { label: 'Oranje', value: '#b45309' },
  { label: 'Paars', value: '#6b3fa0' },
]

/** Browsers report colours as rgb(); compare everything as lowercase hex. */
function toHex(color: string | undefined) {
  if (!color) return ''
  const rgb = color.match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i)
  if (!rgb) return color.toLowerCase()
  return `#${rgb.slice(1).map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`
}

interface ToolButtonProps {
  label: string
  onClick: () => void
  active?: boolean
  disabled?: boolean
  children: ReactNode
}

function ToolButton({ label, onClick, active, disabled, children }: ToolButtonProps) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      // Keep the text selection in the editor when clicking a toolbar button.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        'inline-flex size-11 items-center justify-center rounded-lg border transition-colors disabled:cursor-not-allowed disabled:opacity-40',
        active ? 'border-navy-900 bg-navy-900 text-white' : 'border-transparent text-navy-900 hover:border-navy-200 hover:bg-white',
      )}
    >
      {children}
    </button>
  )
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1">
      {children}
    </div>
  )
}

const Divider = () => <span aria-hidden="true" className="mx-1 hidden h-8 w-px bg-cream-300 sm:block" />

function addLink(editor: Editor) {
  const current = editor.getAttributes('link').href as string | undefined
  const input = window.prompt('Plak of typ het webadres (bijvoorbeeld www.bridge.nl). Laat leeg om de link weg te halen.', current ?? '')
  if (input === null) return
  const url = input.trim()
  if (!url) {
    editor.chain().focus().extendMarkRange('link').unsetLink().run()
    return
  }
  const href = /^(https?:|mailto:|tel:)/i.test(url) ? url : url.includes('@') && !url.includes('/') ? `mailto:${url}` : `https://${url}`
  if (editor.state.selection.empty && !editor.isActive('link')) {
    // Nothing selected: insert the address itself as the link text.
    editor.chain().focus().insertContent({ type: 'text', text: url, marks: [{ type: 'link', attrs: { href } }] }).insertContent(' ').run()
  } else {
    editor.chain().focus().extendMarkRange('link').setLink({ href }).run()
  }
}

function Toolbar({ editor }: { editor: Editor }) {
  const chain = () => editor.chain().focus()
  const style = editor.getAttributes('textStyle') as { fontSize?: string; color?: string }
  const currentSize = style.fontSize ?? ''
  const currentColor = toHex(style.color)

  return (
    <div className="sticky top-0 z-10 space-y-2 rounded-t-lg border-b border-navy-200 bg-cream-100 p-2">
      <div className="flex flex-wrap items-center gap-1">
        <Group label="Opmaak">
          <ToolButton label="Dikgedrukt" active={editor.isActive('bold')} onClick={() => chain().toggleBold().run()}>
            <Bold aria-hidden="true" className="size-5" strokeWidth={2.75} />
          </ToolButton>
          <ToolButton label="Schuin" active={editor.isActive('italic')} onClick={() => chain().toggleItalic().run()}>
            <Italic aria-hidden="true" className="size-5" />
          </ToolButton>
          <ToolButton label="Onderstreept" active={editor.isActive('underline')} onClick={() => chain().toggleUnderline().run()}>
            <Underline aria-hidden="true" className="size-5" />
          </ToolButton>
          <ToolButton label="Doorgestreept" active={editor.isActive('strike')} onClick={() => chain().toggleStrike().run()}>
            <Strikethrough aria-hidden="true" className="size-5" />
          </ToolButton>
        </Group>
        <Divider />
        <Group label="Lijsten">
          <ToolButton label="Opsomming met bolletjes" active={editor.isActive('bulletList')} onClick={() => chain().toggleBulletList().run()}>
            <List aria-hidden="true" className="size-5" />
          </ToolButton>
          <ToolButton label="Genummerde lijst" active={editor.isActive('orderedList')} onClick={() => chain().toggleOrderedList().run()}>
            <ListOrdered aria-hidden="true" className="size-5" />
          </ToolButton>
        </Group>
        <Divider />
        <Group label="Uitlijnen">
          <ToolButton label="Links uitlijnen" active={editor.isActive({ textAlign: 'left' })} onClick={() => chain().setTextAlign('left').run()}>
            <AlignLeft aria-hidden="true" className="size-5" />
          </ToolButton>
          <ToolButton label="Centreren" active={editor.isActive({ textAlign: 'center' })} onClick={() => chain().setTextAlign('center').run()}>
            <AlignCenter aria-hidden="true" className="size-5" />
          </ToolButton>
          <ToolButton label="Rechts uitlijnen" active={editor.isActive({ textAlign: 'right' })} onClick={() => chain().setTextAlign('right').run()}>
            <AlignRight aria-hidden="true" className="size-5" />
          </ToolButton>
        </Group>
        <Divider />
        <Group label="Overig">
          <ToolButton label="Link naar een website" active={editor.isActive('link')} onClick={() => addLink(editor)}>
            <Link2 aria-hidden="true" className="size-5" />
          </ToolButton>
          <ToolButton label="Opmaak weghalen" onClick={() => chain().unsetAllMarks().unsetTextAlign().run()}>
            <RemoveFormatting aria-hidden="true" className="size-5" />
          </ToolButton>
          <ToolButton label="Ongedaan maken" disabled={!editor.can().undo()} onClick={() => chain().undo().run()}>
            <Undo2 aria-hidden="true" className="size-5" />
          </ToolButton>
          <ToolButton label="Opnieuw" disabled={!editor.can().redo()} onClick={() => chain().redo().run()}>
            <Redo2 aria-hidden="true" className="size-5" />
          </ToolButton>
        </Group>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <label className="flex items-center gap-2 font-semibold text-navy-900">
          Grootte
          <select
            value={currentSize}
            onChange={(e) => (e.target.value ? chain().setFontSize(e.target.value).run() : chain().unsetFontSize().run())}
            className="min-h-11 rounded-lg border border-navy-200 bg-white px-3 text-base font-normal text-ink hover:border-navy-300"
          >
            {SIZES.map((s) => (
              <option key={s.label} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <Group label="Tekstkleur">
          <span aria-hidden="true" className="mr-1 font-semibold text-navy-900">
            Kleur
          </span>
          {COLORS.map((c) => {
            const active = currentColor === c.value
            return (
              <button
                key={c.label}
                type="button"
                title={c.label}
                aria-label={`Kleur: ${c.label}`}
                aria-pressed={active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => (c.value ? chain().setColor(c.value).run() : chain().unsetColor().run())}
                className={cn(
                  'flex size-11 items-center justify-center rounded-full border-2 transition-transform hover:scale-105',
                  active ? 'border-navy-900' : 'border-white ring-1 ring-cream-300',
                )}
              >
                <span className="flex size-7 items-center justify-center rounded-full" style={{ background: c.value || '#1b2130' }}>
                  {active && <Check aria-hidden="true" className="size-4 text-white" strokeWidth={3} />}
                </span>
              </button>
            )
          })}
        </Group>
      </div>
    </div>
  )
}

interface RichTextEditorProps {
  id: string
  initialHtml: string
  onChange: (html: string) => void
  describedBy?: string
  invalid?: boolean
}

/** Word-processor style editor. Loaded only on the beheer pages, so visitors never download it. */
export default function RichTextEditor({ id, initialHtml, onChange, describedBy, invalid }: RichTextEditorProps) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: false,
        code: false,
        codeBlock: false,
        blockquote: false,
        horizontalRule: false,
        link: { openOnClick: false, autolink: true, defaultProtocol: 'https', HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' } },
      }),
      TextStyle,
      Color,
      FontSize,
      TextAlign.configure({ types: ['paragraph'], alignments: ['left', 'center', 'right'] }),
    ],
    content: initialHtml || '',
    // Re-render the toolbar on every change so the active buttons stay correct.
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        id,
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-labelledby': `${id}-label`,
        ...(describedBy ? { 'aria-describedby': describedBy } : {}),
        class: 'rich-text min-h-64 px-4 py-4 text-lg focus:outline-none',
      },
    },
    onUpdate: ({ editor }) => onChange(editor.isEmpty ? '' : editor.getHTML()),
  })

  return (
    <div
      className={cn(
        'rounded-lg border bg-white focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-sage-600',
        invalid ? 'border-card-600 ring-1 ring-card-600' : 'border-navy-200',
      )}
    >
      {editor && <Toolbar editor={editor} />}
      <EditorContent editor={editor} />
    </div>
  )
}
