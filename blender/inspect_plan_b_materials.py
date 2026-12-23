"""List image nodes and destinations in the plan B Blender source."""
import bpy, json

records = []
for material in bpy.data.materials:
    if not material.use_nodes:
        continue
    for node in material.node_tree.nodes:
        if node.type != "TEX_IMAGE" or not node.image:
            continue
        destinations = []
        for link in material.node_tree.links:
            if link.from_node == node:
                destinations.append(f"{link.to_node.type}.{link.to_socket.name}")
        records.append({
            "material": material.name,
            "image": node.image.name,
            "colorspace": node.image.colorspace_settings.name,
            "destinations": destinations,
        })
print("PLAN_B_IMAGES " + json.dumps(records, ensure_ascii=False))
