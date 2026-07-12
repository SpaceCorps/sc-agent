# Brainwares Memory Integration

This project uses Brainwares for tracking memories. Because this is a personal assistant, most of our memories do not link directly to code files, but exist purely as Markdown files documenting concepts, todo lists, guides, and plans.

## Memory Lifecycle Rules

1. **Adding Memories**:
   - For any conceptual design, new rule, user preference, or project context, create a memory.
   - Run: `bw add <memory-name> --title "<Memory Title>"`
   - This creates `.brainwares/memories/<memory-name>.md`. You can then edit it to write the detailed markdown.
   - DO NOT run `bw link` unless the memory specifically documents a code file's implementation.

2. **Modifying Memories**:
   - Locate the memory file in `.brainwares/memories/<memory-name>.md`.
   - Edit the markdown content directly to update the documentation or state.
   - For code-linked memories (if any are created via `bw link`), remember to run `bw update <memory-name>` after editing the referenced code to synchronize hashes.

3. **Removing Memories**:
   - If a memory is no longer valid, delete the file `.brainwares/memories/<memory-name>.md`.
   - Then, run `bw shake` to prune any dangling wiki-links or references pointing to the deleted note.

4. **Connecting Memories**:
   - Build a connected knowledge graph by linking related memories using Obsidian-style wiki-links: `[[other-memory-name]]`.
   - Run `bw status` to check if your modifications broke any wiki-links or left memories orphaned.
