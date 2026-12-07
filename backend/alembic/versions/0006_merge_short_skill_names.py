"""Founders tagged "AI" and founders tagged "Artificial Intelligence" are now one skill, so they match resumes."""

from alembic import op

revision = "0006"
down_revision = "0005"


def upgrade():
    op.execute("""
    create temporary table skill_renames (short_slug text, full_name text, full_slug text) on commit drop;
    insert into skill_renames values
        ('ai', 'Artificial Intelligence', 'artificial-intelligence'),
        ('ml', 'Machine Learning', 'machine-learning'),
        ('nlp', 'Natural Language Processing', 'natural-language-processing'),
        ('genai', 'Generative AI', 'generative-ai'),
        ('llm', 'Large Language Models', 'large-language-models'),
        ('llms', 'Large Language Models', 'large-language-models');

    -- A short name with no full-name twin is simply renamed.
    update skills set name = skill_renames.full_name, slug = skill_renames.full_slug
    from skill_renames
    where skills.slug = skill_renames.short_slug
      and not exists (select 1 from skills full_skill where full_skill.slug = skill_renames.full_slug);

    -- A short name with a twin moves its people, users and aliases to the twin, then goes.
    create temporary table skill_merges on commit drop as
    select short_skill.id as short_id, full_skill.id as full_id
    from skill_renames
    join skills short_skill on short_skill.slug = skill_renames.short_slug
    join skills full_skill on full_skill.slug = skill_renames.full_slug;

    insert into person_skills (person_id, skill_id, source_id, evidence)
    select person_id, full_id, source_id, evidence from person_skills join skill_merges on skill_id = short_id
    on conflict do nothing;
    insert into user_skills (user_id, skill_id, origin, evidence)
    select user_id, full_id, origin, evidence from user_skills join skill_merges on skill_id = short_id
    on conflict do nothing;
    delete from person_skills using skill_merges where skill_id = short_id;
    delete from user_skills using skill_merges where skill_id = short_id;
    update entity_aliases set entity_id = full_id
    from skill_merges where entity_type = 'skill' and entity_id = short_id;
    delete from skills using skill_merges where id = short_id;
    """)


def downgrade():
    # The merged rows can't be told apart again; the merge is safe to keep.
    pass
