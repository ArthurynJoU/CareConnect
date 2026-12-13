from sentence_transformers import SentenceTransformer
from sentence_transformers.util import cos_sim

# Model runs on your computer; it is downloaded the first time
model = SentenceTransformer("jinaai/jina-embeddings-v2-base-de", trust_remote_code=True)

# Josef's "Topics he enjoys" and the interests of four test volunteers
person = "Gardening, old cars, SK Sturm Graz"
volunteers = {
    "Lukas": "football, old cars",
    "Lena": "gardening, hiking, baking",
    "Anna": "choir singing, gardening, knitting",
    "Hanna": "dancing, cafes, reading the newspaper",
}

p = model.encode(person)
print("Vector length:", len(p))
for name, text in volunteers.items():
    v = model.encode(text)
    print(f"{name:6} {cos_sim(p, v).item():.3f}  {text}")